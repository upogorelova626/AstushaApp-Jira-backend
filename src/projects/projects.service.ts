import { BadRequestException, Injectable } from '@nestjs/common';

import { PrismaService } from 'src/generated/prisma/prisma.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { ProjectMemberRole } from 'src/generated/prisma/enums';

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  async createProject(userId: string, dto: CreateProjectDto) {
    const memberIds = dto.memberIds ?? [];

    const uniqueMemberIds = [...new Set(memberIds)].filter(
      (memberId) => memberId !== userId,
    );

    if (uniqueMemberIds.length > 0) {
      const existingUsers = await this.prisma.user.findMany({
        where: {
          id: {
            in: uniqueMemberIds,
          },
        },
        select: {
          id: true,
        },
      });

      if (existingUsers.length !== uniqueMemberIds.length) {
        throw new BadRequestException(
          'Один или несколько участников не найдены',
        );
      }
    }

    return this.prisma.project.create({
      data: {
        title: dto.title,
        description: dto.description,
        priority: dto.priority,
        deadline: new Date(dto.deadline),
        creatorId: userId,
        members: {
          create: [
            {
              userId,
              role: ProjectMemberRole.OWNER,
            },
            ...uniqueMemberIds.map((memberId) => ({
              userId: memberId,
              role: ProjectMemberRole.MEMBER,
            })),
          ],
        },
      },
      include: {
        members: {
          include: {
            user: true,
          },
        },
        tasks: true,
      },
    });
  }

  async getProjects() {
    return this.prisma.project.findMany({
      include: {
        creator: {
          select: {
            id: true,
            login: true,
            email: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
          },
        },
        members: {
          include: {
            user: {
              select: {
                id: true,
                login: true,
                email: true,
                firstName: true,
                lastName: true,
                avatarUrl: true,
              },
            },
          },
        },
        tasks: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
}
