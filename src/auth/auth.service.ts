import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';

import { PrismaService } from 'src/generated/prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const userByLogin = await this.prismaService.user.findUnique({
      where: {
        login: dto.login,
      },
    });

    if (userByLogin) {
      throw new ConflictException(
        'Пользователь с таким логином уже существует',
      );
    }

    const userByEmail = await this.prismaService.user.findUnique({
      where: {
        email: dto.email,
      },
    });

    if (userByEmail) {
      throw new ConflictException('Пользователь с таким email уже существует');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prismaService.user.create({
      data: {
        login: dto.login,
        email: dto.email,
        passwordHash,
      },
    });

    const refreshToken = await this.createRefreshToken(user.id);

    return {
      accessToken: this.generateAccessToken(user.id, user.login),
      refreshToken,
      user: {
        id: user.id,
        login: user.login,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        avatarUrl: user.avatarUrl,
      },
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prismaService.user.findUnique({
      where: {
        email: dto.email,
      },
    });

    if (!user) {
      throw new UnauthorizedException('Неверный email или пароль');
    }

    const isPasswordValid = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Неверный email или пароль');
    }

    const refreshToken = await this.createRefreshToken(user.id);

    return {
      accessToken: this.generateAccessToken(user.id, user.login),
      refreshToken,
      user: {
        id: user.id,
        login: user.login,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        avatarUrl: user.avatarUrl,
      },
    };
  }

  async refresh(refreshToken: string) {
    const { tokenId, rawToken } = this.parseRefreshToken(refreshToken);

    const savedToken = await this.prismaService.refreshToken.findUnique({
      where: {
        id: tokenId,
      },
      include: {
        user: true,
      },
    });

    if (!savedToken) {
      throw new UnauthorizedException('Невалидный refresh token');
    }

    if (savedToken.revokedAt) {
      throw new UnauthorizedException('Refresh token отозван');
    }

    if (savedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token истёк');
    }

    const isRefreshTokenValid = await bcrypt.compare(
      rawToken,
      savedToken.tokenHash,
    );

    if (!isRefreshTokenValid) {
      throw new UnauthorizedException('Невалидный refresh token');
    }

    await this.prismaService.refreshToken.update({
      where: {
        id: savedToken.id,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    const newRefreshToken = await this.createRefreshToken(savedToken.user.id);

    return {
      accessToken: this.generateAccessToken(
        savedToken.user.id,
        savedToken.user.login,
      ),
      refreshToken: newRefreshToken,
      user: {
        id: savedToken.user.id,
        login: savedToken.user.login,
        email: savedToken.user.email,
        firstName: savedToken.user.firstName,
        lastName: savedToken.user.lastName,
        avatarUrl: savedToken.user.avatarUrl,
      },
    };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }

    try {
      const { tokenId } = this.parseRefreshToken(refreshToken);

      await this.prismaService.refreshToken.updateMany({
        where: {
          id: tokenId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    } catch {
      return;
    }
  }

  private generateAccessToken(userId: string, login: string): string {
    return this.jwtService.sign({
      sub: userId,
      login,
    });
  }

  private async createRefreshToken(userId: string): Promise<string> {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = await bcrypt.hash(rawToken, 10);
    const expiresAt = this.getRefreshTokenExpiresAt();

    const savedToken = await this.prismaService.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });

    return `${savedToken.id}.${rawToken}`;
  }

  private parseRefreshToken(refreshToken: string): {
    tokenId: string;
    rawToken: string;
  } {
    const [tokenId, rawToken] = refreshToken.split('.');

    if (!tokenId || !rawToken) {
      throw new UnauthorizedException('Невалидный refresh token');
    }

    return {
      tokenId,
      rawToken,
    };
  }

  private getRefreshTokenExpiresAt(): Date {
    const expiresInDays =
      Number(this.configService.get<string>('REFRESH_TOKEN_EXPIRES_DAYS')) || 7;

    const expiresAt = new Date();

    expiresAt.setDate(expiresAt.getDate() + expiresInDays);

    return expiresAt;
  }
}
