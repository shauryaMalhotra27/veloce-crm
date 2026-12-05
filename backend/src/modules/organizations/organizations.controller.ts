import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope, PaginationQuerySchema } from '../../common/utils/response.util';
import {
  InviteMemberSchema,
  OrganizationsService,
  UpdateMemberRoleSchema,
  UpdateOrgSchema,
} from './organizations.service';

@ApiTags('Organization')
@ApiBearerAuth()
@Controller('org')
export class OrganizationsController {
  constructor(private readonly orgService: OrganizationsService) {}

  @Get()
  async getOrg(@CurrentUser() auth: AuthContext, @RequestId() requestId: string) {
    const org = await this.orgService.getOrganization(auth.organizationId);
    return buildEnvelope(org, requestId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch()
  async updateOrg(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(UpdateOrgSchema)) dto: ReturnType<typeof UpdateOrgSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const updated = await this.orgService.updateOrganization(auth.organizationId, auth.userId, dto);
    return buildEnvelope(updated, requestId);
  }

  @Get('members')
  async listMembers(@CurrentUser() auth: AuthContext, @RequestId() requestId: string) {
    const members = await this.orgService.listMembers(auth.organizationId);
    return buildEnvelope(members, requestId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('members/invite')
  async inviteMember(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(InviteMemberSchema)) dto: ReturnType<typeof InviteMemberSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const member = await this.orgService.inviteMember(auth.organizationId, auth.userId, dto);
    return buildEnvelope(member, requestId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('members/:memberId')
  async updateMemberRole(
    @CurrentUser() auth: AuthContext,
    @Param('memberId') memberId: string,
    @Body(new ZodValidationPipe(UpdateMemberRoleSchema)) dto: ReturnType<typeof UpdateMemberRoleSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const updated = await this.orgService.updateMemberRole(
      auth.organizationId,
      auth.userId,
      auth.role,
      memberId,
      dto,
    );
    return buildEnvelope(updated, requestId);
  }

  @Roles('OWNER', 'ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete('members/:memberId')
  async removeMember(@CurrentUser() auth: AuthContext, @Param('memberId') memberId: string): Promise<void> {
    await this.orgService.removeMember(auth.organizationId, auth.userId, memberId);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('audit-logs')
  async listAuditLogs(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(PaginationQuerySchema, HttpStatus.BAD_REQUEST))
    query: ReturnType<typeof PaginationQuerySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const { items, total } = await this.orgService.listAuditLogs(auth.organizationId, query.page, query.limit);
    return buildEnvelope(items, requestId, {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    });
  }
}
