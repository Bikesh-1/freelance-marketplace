import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ disputeId: string }> };

export async function POST(req: NextRequest, { params }: RouteContext) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "CLIENT" && session.user.role !== "FREELANCER") {
      return NextResponse.json({ message: "Only dispute participants can comment" }, { status: 403 });
    }

    const { disputeId } = await params;
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }

    const commentBody =
      body && typeof body === "object" && !Array.isArray(body) &&
      typeof (body as Record<string, unknown>).body === "string"
        ? ((body as Record<string, string>).body).trim()
        : "";

    if (!commentBody || commentBody.length > 5000) {
      return NextResponse.json(
        { message: "Comment must be between 1 and 5000 characters" },
        { status: 400 }
      );
    }

    const dispute = await prisma.dispute.findUnique({
      where: { id: disputeId },
      select: {
        id: true,
        status: true,
        openedById: true,
        milestone: {
          select: {
            job: {
              select: {
                client: { select: { userId: true } },
                selectedFreelancer: { select: { userId: true } },
              },
            },
          },
        },
      },
    });

    if (!dispute) {
      return NextResponse.json({ message: "Dispute not found" }, { status: 404 });
    }

    const clientUserId = dispute.milestone.job.client.userId;
    const freelancerUserId = dispute.milestone.job.selectedFreelancer?.userId;
    const isParticipant =
      session.user.id === clientUserId || session.user.id === freelancerUserId;

    if (!isParticipant) {
      return NextResponse.json({ message: "You are not a participant in this dispute" }, { status: 403 });
    }

    if (dispute.status === "RESOLVED" || dispute.status === "REJECTED") {
      return NextResponse.json({ message: "This dispute is closed and no longer accepts comments" }, { status: 409 });
    }

    const comment = await prisma.disputeComment.create({
      data: {
        disputeId,
        authorId: session.user.id,
        body: commentBody,
      },
      select: {
        id: true,
        body: true,
        createdAt: true,
        author: { select: { id: true, name: true, role: true } },
      },
    });

    const otherPartyId =
      session.user.id === clientUserId ? freelancerUserId : clientUserId;

    if (otherPartyId) {
      await prisma.notification.create({
        data: {
          userId: otherPartyId,
          type: "SYSTEM",
          title: "New dispute response",
          message: "The other party added a response to your milestone dispute.",
        },
      }).catch((error) => {
        console.error("Dispute comment notification error:", error);
      });
    }

    return NextResponse.json({ success: true, comment }, { status: 201 });
  } catch (error) {
    console.error("POST /api/dispute/[disputeId]/comments error:", error);
    return NextResponse.json({ message: "Unable to add dispute comment" }, { status: 500 });
  }
}
