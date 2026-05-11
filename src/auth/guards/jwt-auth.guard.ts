import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

const ACCESS_TOKEN_COOKIE_NAME = 'accessToken';

type JwtPayload = {
  sub: string;
  login: string;
};

type RequestWithUser = Request & {
  user?: {
    id: string;
    login: string;
  };
};

type RequestCookies = {
  cookies?: Record<string, unknown>;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException('Токен не передан');
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);

      request.user = {
        id: payload.sub,
        login: payload.login,
      };
    } catch {
      throw new UnauthorizedException('Невалидный токен');
    }

    return true;
  }

  private extractToken(request: Request): string | undefined {
    return (
      this.extractTokenFromCookieParser(request) ??
      this.extractTokenFromCookieHeader(request) ??
      this.extractTokenFromAuthorizationHeader(request)
    );
  }

  private extractTokenFromCookieParser(request: Request): string | undefined {
    const requestWithCookies = request as unknown as RequestCookies;
    const token = requestWithCookies.cookies?.[ACCESS_TOKEN_COOKIE_NAME];

    return typeof token === 'string' ? token : undefined;
  }

  private extractTokenFromCookieHeader(request: Request): string | undefined {
    const cookieHeader = request.headers.cookie;

    if (!cookieHeader) {
      return undefined;
    }

    const cookies = cookieHeader.split(';').map((cookie) => cookie.trim());

    const accessTokenCookie = cookies.find((cookie) =>
      cookie.startsWith(`${ACCESS_TOKEN_COOKIE_NAME}=`),
    );

    if (!accessTokenCookie) {
      return undefined;
    }

    return accessTokenCookie.split('=')[1];
  }

  private extractTokenFromAuthorizationHeader(
    request: Request,
  ): string | undefined {
    const authorization = request.headers.authorization;

    if (!authorization) {
      return undefined;
    }

    const [type, token] = authorization.split(' ');

    return type === 'Bearer' ? token : undefined;
  }
}
