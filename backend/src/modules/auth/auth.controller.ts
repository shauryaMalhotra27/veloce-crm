import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AuthContext, CurrentUser, Public, RequestId } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope } from '../../common/utils/response.util';
import { loadEnv } from '../../config/env.schema';
import {
  ForgotPasswordDto,
  ForgotPasswordSchema,
  LoginDto,
  LoginSchema,
  RegisterDto,
  RegisterSchema,
  SwitchOrgDto,
  SwitchOrgSchema,
} from './auth.schemas';
import { AuthService } from './auth.service';

const REFRESH_COOKIE = 'veloce_refresh';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private setRefreshCookie(res: Response, token: string): void {
    const env = loadEnv();
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/api/v1/auth',
      maxAge: env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
  }

  @Public()
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(RegisterSchema)) dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @RequestId() requestId: string,
  ) {
    const result = await this.authService.register(dto, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    this.setRefreshCookie(res, result.refreshToken);
    return buildEnvelope(
      { accessToken: result.accessToken, user: result.user, organization: result.organization },
      requestId,
    );
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(
    @Body(new ZodValidationPipe(LoginSchema)) dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @RequestId() requestId: string,
  ) {
    const result = await this.authService.login(dto, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    this.setRefreshCookie(res, result.refreshToken);
    return buildEnvelope(
      { accessToken: result.accessToken, user: result.user, organization: result.organization },
      requestId,
    );
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @RequestId() requestId: string,
  ) {
    const token = (req.cookies?.[REFRESH_COOKIE] as string | undefined) ?? '';
    const result = await this.authService.refresh(token, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    this.setRefreshCookie(res, result.refreshToken);
    return buildEnvelope(
      { accessToken: result.accessToken, user: result.user, organization: result.organization },
      requestId,
    );
  }

  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    await this.authService.logout(token);
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
  }

  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post('switch-org')
  async switchOrg(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(SwitchOrgSchema)) dto: SwitchOrgDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @RequestId() requestId: string,
  ) {
    const result = await this.authService.switchOrg(auth.userId, dto, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    this.setRefreshCookie(res, result.refreshToken);
    return buildEnvelope(
      { accessToken: result.accessToken, user: result.user, organization: result.organization },
      requestId,
    );
  }

  @ApiBearerAuth()
  @Get('me')
  async getMe(@CurrentUser() auth: AuthContext, @RequestId() requestId: string) {
    const data = await this.authService.getMe(auth.userId, auth.organizationId);
    return buildEnvelope(data, requestId);
  }

  @Public()
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('forgot-password')
  async forgotPassword(
    @Body(new ZodValidationPipe(ForgotPasswordSchema)) dto: ForgotPasswordDto,
    @RequestId() requestId: string,
  ) {
    await this.authService.requestPasswordReset(dto.email);
    return buildEnvelope({ message: 'If an account exists for that email, reset instructions were queued.' }, requestId);
  }
}
