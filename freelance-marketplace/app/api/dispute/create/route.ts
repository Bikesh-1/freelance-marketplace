import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "CLIENT" && session.user.role !== "FREELANCER") {
      return NextResponse.json(
        { message: "Only clients or freelancers can raise disputes" },
        { status: 403 }
      );
    }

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
    const milestoneId = typeof input.milestoneId === "string" ? input.milestoneId.trim() : "";
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    const evidence = typeof input.evidence === "string" ? input.evidence.trim() : "";

    if (!milestoneId) {
      return NextResponse.json({ message: "Milestone ID is required" }, { status: 400 });
    }
    if (!reason || reason.length > 5000) {
      return NextResponse.json(
        { message: "Dispute reason must be between 1 and 5000 characters" },
        { status: 400 }
      );
    }
    if (evidence.length > 10000) {
      return NextResponse.json({ message: "Evidence is too long" }, { status: 400 });
    }

    const milestone = await prisma.milestone.findUnique({
      where: { id: milestoneId },
      include: {
        job: {
          select: {
            id: true,
            clientId: true,
            selectedFreelancerId: true,
          },
        },
        escrow: true,
      },
    });

    if (!milestone) {
      return NextResponse.json({ message: "Milestone not found" }, { status: 404 });
    }

    let clientProfileId: string | null = null;
    let freelancerProfileId: string | null = null;

    if (session.user.role === "CLIENT") {
      const profile = await prisma.clientProfile.findUnique({
        where: { userId: session.user.id },
        select: { id: true },
      });
      if (!profile) {
        return NextResponse.json({ message: "Client profile not found" }, { status: 404 });
      }
      clientProfileId = profile.id;
    } else {
      const profile = await prisma.freelancerProfile.findUnique({
        where: { userId: session.user.id },
        select: { id: true },
      });
      if (!profile) {
        return NextResponse.json({ message: "Freelancer profile not found" }, { status: 404 });
      }
      freelancerProfileId = profile.id;
    }

    const isClient = clientProfileId === milestone.job.clientId;
    const isFreelancer = freelancerProfileId === milestone.job.selectedFreelancerId;
    if (!isClient && !isFreelancer) {
      return NextResponse.json(
        { message: "You are not a participant in this job" },
        { status: 403 }
      );
    }

    if (!milestone.escrow) {
      return NextResponse.json(
        { message: "Escrow not found for this milestone" },
        { status: 400 }
      );
    }

    // The conditional update is the concurrency guard: only one request can
    // move a funded/submitted milestone into DISPUTED.
    const result = await prisma.$transaction(async (tx) => {
      const changed = await tx.milestone.updateMany({
        where: {
          id: milestoneId,
          status: { in: ["FUNDED", "SUBMITTED"] },
          escrowId: { not: null },
        },
        data: { status: "DISPUTED" },
      });

      if (changed.count !== 1) {
        return null;
      }

      const dispute = await tx.dispute.create({
        data: {
          milestoneId,
          openedById: session.user.id,
          reason,
          evidence: evidence || null,
          status: "OPEN",
        },
      });

      return { dispute };
    });

    if (!result) {
      return NextResponse.json(
        { message: "This milestone is no longer eligible for a new dispute" },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Dispute raised successfully",
        dispute: result.dispute,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create dispute error:", error);
    return NextResponse.json({ message: "Server Error" }, { status: 500 });
  }
}
