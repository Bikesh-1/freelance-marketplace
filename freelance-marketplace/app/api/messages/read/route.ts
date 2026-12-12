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

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ message: "Invalid request body" }, { status: 400 });
    }

    const jobId =
      typeof (body as Record<string, unknown>).jobId === "string"
        ? ((body as Record<string, unknown>).jobId as string).trim()
        : "";

    if (!jobId) {
      return NextResponse.json({ message: "jobId is required" }, { status: 400 });
    }

    // Only the client or selected freelancer assigned to this job may mark
    // messages in the job conversation as read.
    const participantJob = await prisma.job.findFirst({
      where: {
        id: jobId,
        OR: [
          { client: { userId: session.user.id } },
          { selectedFreelancer: { userId: session.user.id } },
        ],
      },
      select: { id: true },
    });

    if (!participantJob) {
      return NextResponse.json({ message: "Job not found or access denied" }, { status: 404 });
    }

    await prisma.message.updateMany({
      where: { jobId, receiverId: session.user.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Mark messages read error:", error);
    return NextResponse.json({ message: "Server Error" }, { status: 500 });
  }
}
