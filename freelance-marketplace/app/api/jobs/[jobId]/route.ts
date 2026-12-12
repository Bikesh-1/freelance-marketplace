import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId } = await params;

    const job = await prisma.job.findUnique({
      where: { id: jobId },
      include: {
        // Do not serialize the entire client profile (or its related user).
        client: {
          select: {
            id: true,
            companyName: true,
            companyBio: true,
            website: true,
            country: true,
          },
        },
        skills: {
          include: {
            skill: true,
          },
        },
      },
    });

    if (!job) {
      return NextResponse.json({ message: "Job not found" }, { status: 404 });
    }

    return NextResponse.json(job);
  } catch (error) {
    console.error("Fetch job details error:", error);
    return NextResponse.json({ message: "Server Error" }, { status: 500 });
  }
}
