import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';

import { PrismaService } from 'src/generated/prisma/prisma.service';
import { ChangePasswordDto } from 'src/auth/dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prismaService: PrismaService) {}

  async getProfile(userId: string) {
    const user = await this.prismaService.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        login: true,
        email: true,
        firstName: true,
        lastName: true,
        position: true,
        about: true,
        avatarUrl: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }

    return user;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const currentUser = await this.prismaService.user.findUnique({
      where: {
        id: userId,
      },
    });

    if (!currentUser) {
      throw new NotFoundException('Пользователь не найден');
    }

    const email = dto.email?.trim();

    if (email && email !== currentUser.email) {
      const userByEmail = await this.prismaService.user.findUnique({
        where: {
          email,
        },
      });

      if (userByEmail) {
        throw new ConflictException(
          'Пользователь с таким email уже существует',
        );
      }
    }

    return this.prismaService.user.update({
      where: {
        id: userId,
      },
      data: {
        firstName: this.normalizeOptionalString(dto.firstName),
        lastName: this.normalizeOptionalString(dto.lastName),
        position: this.normalizeOptionalString(dto.position),
        email,
        about: this.normalizeOptionalString(dto.about),
        avatarUrl: this.normalizeOptionalString(dto.avatarUrl),
      },
      select: {
        id: true,
        login: true,
        email: true,
        firstName: true,
        lastName: true,
        position: true,
        about: true,
        avatarUrl: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prismaService.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        passwordHash: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }

    const isCurrentPasswordValid = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );

    if (!isCurrentPasswordValid) {
      throw new UnauthorizedException('Текущий пароль указан неверно');
    }

    const isSamePassword = await bcrypt.compare(
      dto.newPassword,
      user.passwordHash,
    );

    if (isSamePassword) {
      throw new BadRequestException(
        'Новый пароль не должен совпадать с текущим',
      );
    }

    const newPasswordHash = await bcrypt.hash(dto.newPassword, 10);

    await this.prismaService.$transaction([
      this.prismaService.user.update({
        where: {
          id: userId,
        },
        data: {
          passwordHash: newPasswordHash,
        },
      }),

      this.prismaService.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      }),
    ]);
  }

  async deleteProfile(userId: string): Promise<void> {
    const user = await this.prismaService.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }

    await this.prismaService.user.delete({
      where: {
        id: userId,
      },
    });
  }

  private normalizeOptionalString(
    value: string | undefined,
  ): string | null | undefined {
    if (value === undefined) {
      return undefined;
    }

    return value.trim() || null;
  }
}
