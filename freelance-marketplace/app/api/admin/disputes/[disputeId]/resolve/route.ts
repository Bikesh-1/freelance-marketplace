import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
    const note = typeof input.note === "string" ? input.note.trim() : "";

    if (decision !== "CLIENT_WON" && decision !== "FREELANCER_WON") {
      return NextResponse.json({ message: "Invalid dispute decision" }, { status: 400 });
    }
    if (note.length > 5000) {
      return NextResponse.json({ message: "Admin note is too long" }, { status: 400 });
    }

    const dispute = await prisma.dispute.findUnique({
      where: { id: disputeId },
      select: { id: true, status: true, milestoneId: true },
    });

    if (!dispute) {
      return NextResponse.json({ message: "Dispute not found" }, { status: 404 });
    }
    if (dispute.status !== "OPEN" && dispute.status !== "UNDER_REVIEW") {
      return NextResponse.json({ message: "Dispute is already resolved" }, { status: 409 });
    }

    // Record the adjudication only. A decision is not proof that an on-chain
    // escrow release/refund succeeded, so leave the milestone DISPUTED until
    // the corresponding settlement transaction is verified by its own flow.
    const updated = await prisma.dispute.updateMany({
      where: {
        id: disputeId,
        status: { in: ["OPEN", "UNDER_REVIEW"] },
      },
      data: {
        status: "RESOLVED",
        adminNotes: [
          `Decision: ${decision}`,
          note || null,
          "Settlement pending: verify the corresponding escrow transaction before changing milestone status.",
        ].filter(Boolean).join("\n"),
        resolvedAt: new Date(),
      },
    });

    if (updated.count !== 1) {
      return NextResponse.json({ message: "Dispute status changed; refresh and try again" }, { status: 409 });
    }

    const resolvedDispute = await prisma.dispute.findUnique({
      where: { id: disputeId },
    });

    return NextResponse.json({
      success: true,
      message: "Dispute decision recorded. Escrow settlement must be verified separately.",
      dispute: resolvedDispute,
    });
  } catch (error) {
    console.error("Resolve dispute error:", error);
    return NextResponse.json({ message: "Server Error" }, { status: 500 });
  }
}
