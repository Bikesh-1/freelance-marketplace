import { ethers, Prisma } from "ethers";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { verifyTransaction } from "@/lib/blockchain/verifyTransaction";
import { getServerProvider } from "@/lib/blockchain/provider";
import { escrowAbi } from "@/lib/blockchain/escrowAbi";

function getNetworkLabel(chainId: bigint): string {
  if (chainId === 11155111n) return "sepolia";
  if (chainId === 31337n) return "hardhat-local";
  return `chain-${chainId.toString()}`;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ disputeId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "ADMIN") {
      return NextResponse.json({ message: "Admin access required" }, { status: 403 });
    }

    const { disputeId } = await params;
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ message: "Invalid request body" }, { status: 400 });
    }

    const input = body as Record<string, unknown>;
    const decision = input.decision;
    const txHash = typeof input.txHash === "string" ? input.txHash.trim() : "";
    const note = typeof input.note === "string" ? input.note.trim() : "";
    if (decision !== "CLIENT_WON" && decision !== "FREELANCER_WON") {
      return NextResponse.json({ message: "Invalid dispute decision" }, { status: 400 });
    }
    if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
      return NextResponse.json({ message: "A successful escrow settlement transaction hash is required" }, { status: 400 });
    }
    if (note.length > 5000) {
      return NextResponse.json({ message: "Admin note is too long" }, { status: 400 });
    }

    const dispute = await prisma.dispute.findUnique({
      where: { id: disputeId },
      include: {
        milestone: {
          include: {
            escrow: true,
            job: {
              include: {
                client: { select: { userId: true, user: { select: { walletAddress: true } } } },
                selectedFreelancer: { select: { userId: true, user: { select: { walletAddress: true } } } },
              },
            },
          },
        },
      },
    });

    if (!dispute) {
      return NextResponse.json({ message: "Dispute not found" }, { status: 404 });
    }
    if (dispute.status !== "OPEN" && dispute.status !== "UNDER_REVIEW") {
      return NextResponse.json({ message: "Dispute is already resolved" }, { status: 409 });
    }

    const escrow = dispute.milestone.escrow;
    const clientWallet = dispute.milestone.job.client.user.walletAddress;
    const freelancerWallet = dispute.milestone.job.selectedFreelancer?.user.walletAddress;
    if (!escrow || escrow.blockchainEscrowId === null || !ethers.isAddress(escrow.contractAddress)) {
      return NextResponse.json({ message: "This dispute has no valid linked blockchain escrow" }, { status: 409 });
    }
    if (!clientWallet || !freelancerWallet) {
      return NextResponse.json({ message: "Client or freelancer wallet is missing from the job profile" }, { status: 409 });
    }
    if (escrow.status !== "FUNDED" || dispute.milestone.status !== "DISPUTED") {
      return NextResponse.json({ message: "The linked escrow must be FUNDED and the milestone must be DISPUTED" }, { status: 409 });
    }

    const { receipt, transaction, chainId } = await verifyTransaction(txHash);
    const network = getNetworkLabel(chainId);
    if (!transaction.to || transaction.to.toLowerCase() !== escrow.contractAddress.toLowerCase()) {
      return NextResponse.json({ message: "Settlement transaction targets a different contract" }, { status: 400 });
    }

    const iface = new ethers.Interface(escrowAbi);
    const parsed = iface.parseTransaction({ data: transaction.data, value: transaction.value });
    const expectedMethod = decision === "CLIENT_WON" ? "adminRefundClient" : "adminReleasePayment";
    if (!parsed || parsed.name !== expectedMethod ||
        BigInt(parsed.args[0].toString()) !== BigInt(escrow.blockchainEscrowId)) {
      return NextResponse.json({ message: `Transaction must call ${expectedMethod} for this escrow ID` }, { status: 400 });
    }

    const chainContract = new ethers.Contract(escrow.contractAddress, escrowAbi, getServerProvider());
    const ownerAddress = await chainContract.owner();
    if (transaction.from.toLowerCase() !== ownerAddress.toLowerCase()) {
      return NextResponse.json({ message: "Settlement transaction was not sent by the escrow contract owner" }, { status: 403 });
    }

    const expectedEvent = decision === "CLIENT_WON" ? "PaymentRefunded" : "PaymentReleased";
    const expectedRecipient = decision === "CLIENT_WON" ? clientWallet : freelancerWallet;
    const event = receipt.logs
      .filter((log) => log.address.toLowerCase() === escrow.contractAddress.toLowerCase())
      .map((log) => {
        try { return iface.parseLog({ topics: [...log.topics], data: log.data }); }
        catch { return null; }
      })
      .find((item) =>
        item?.name === expectedEvent &&
        BigInt(item.args[0].toString()) === BigInt(escrow.blockchainEscrowId!) &&
        item.args[1].toLowerCase() === expectedRecipient.toLowerCase()
      );

    if (!event) {
      return NextResponse.json({ message: `Verified ${expectedEvent} event was not found for this escrow and recipient` }, { status: 400 });
    }

    const eventAmountWei = BigInt(event.args[2].toString());
    const expectedAmountWei = ethers.parseEther(String(escrow.amount));
    const toleranceWei = ethers.parseEther("0.000001");
    const amountDifference = eventAmountWei >= expectedAmountWei
      ? eventAmountWei - expectedAmountWei
      : expectedAmountWei - eventAmountWei;
    if (eventAmountWei <= 0n || amountDifference > toleranceWei) {
      return NextResponse.json({ message: "On-chain settlement amount does not match the database escrow amount" }, { status: 409 });
    }

    const chainEscrow = await chainContract.getEscrow(escrow.blockchainEscrowId);
    const expectedChainStatus = decision === "CLIENT_WON" ? 3 : 2;
    if (
      chainEscrow[0].toLowerCase() !== clientWallet.toLowerCase() ||
      chainEscrow[1].toLowerCase() !== freelancerWallet.toLowerCase() ||
      Number(chainEscrow[3]) !== expectedChainStatus ||
      BigInt(chainEscrow[2].toString()) !== 0n
    ) {
      return NextResponse.json({ message: "On-chain escrow state does not match the selected dispute decision" }, { status: 409 });
    }

    const finalEscrowStatus = decision === "CLIENT_WON" ? "REFUNDED" : "RELEASED";
    const finalMilestoneStatus = decision === "CLIENT_WON" ? "REFUNDED" : "RELEASED";
    const eventAmount = Number(ethers.formatEther(eventAmountWei));

    const result = await prisma.$transaction(async (tx) => {
      const disputeChanged = await tx.dispute.updateMany({
        where: { id: disputeId, status: { in: ["OPEN", "UNDER_REVIEW"] } },
        data: {
          status: "RESOLVED",
          adminNotes: [
            `Decision: ${decision}`,
            note || null,
            `Verified on-chain settlement: ${txHash}`,
          ].filter(Boolean).join("\\n"),
          resolvedAt: new Date(),
        },
      });
      if (disputeChanged.count !== 1) throw new Error("DISPUTE_ALREADY_PROCESSED");

      const escrowChanged = await tx.escrow.updateMany({
        where: { id: escrow.id, status: "FUNDED" },
        data: { status: finalEscrowStatus, transactionHash: txHash, network },
      });
      if (escrowChanged.count !== 1) throw new Error("ESCROW_ALREADY_PROCESSED");

      const milestoneChanged = await tx.milestone.updateMany({
        where: { id: dispute.milestoneId, status: "DISPUTED" },
        data: { status: finalMilestoneStatus },
      });
      if (milestoneChanged.count !== 1) throw new Error("MILESTONE_ALREADY_PROCESSED");

      const existingEscrowTx = await tx.escrowTransaction.findUnique({
        where: { transactionHash: txHash },
        select: { id: true, escrowId: true },
      });
      if (existingEscrowTx && existingEscrowTx.escrowId !== escrow.id) {
        throw new Error("TX_HASH_ALREADY_USED");
      }
      if (!existingEscrowTx) {
        await tx.escrowTransaction.create({
          data: {
            escrowId: escrow.id,
            type: decision === "CLIENT_WON" ? "REFUNDED" : "RELEASED",
            transactionHash: txHash,
            amount: eventAmount,
            fromAddress: transaction.from,
            toAddress: expectedRecipient,
            network,
          },
        });
      }

      const existingTransaction = await tx.transaction.findFirst({
        where: { txHash },
        select: { id: true, escrowId: true },
      });
      if (existingTransaction && existingTransaction.escrowId !== escrow.id) {
        throw new Error("TX_HASH_ALREADY_USED");
      }
      if (!existingTransaction) {
        await tx.transaction.create({
          data: {
            escrowId: escrow.id,
            txHash,
            amount: eventAmount,
            fromAddress: transaction.from,
            toAddress: expectedRecipient,
            network,
            status: "CONFIRMED",
            blockNumber: receipt.blockNumber,
            gasUsed: receipt.gasUsed.toString(),
          },
        });
      }

      return {
        dispute: await tx.dispute.findUnique({ where: { id: disputeId } }),
        escrow: await tx.escrow.findUnique({ where: { id: escrow.id } }),
        milestone: await tx.milestone.findUnique({ where: { id: dispute.milestoneId } }),
      };
    });

    return NextResponse.json({
      success: true,
      message: "Dispute resolved and verified escrow settlement synced",
      ...result,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not resolve dispute";
    if (message === "DISPUTE_ALREADY_PROCESSED" || message === "ESCROW_ALREADY_PROCESSED" || message === "MILESTONE_ALREADY_PROCESSED") {
      return NextResponse.json({ message: "Dispute or escrow state changed during settlement; refresh and check the transaction before retrying" }, { status: 409 });
    }
    if (message === "TX_HASH_ALREADY_USED") {
      return NextResponse.json({ message: "This transaction hash is already linked to another escrow" }, { status: 409 });
    }
    console.error("Resolve dispute error:", error);
    return NextResponse.json({ message }, { status: 500 });
  }
}
