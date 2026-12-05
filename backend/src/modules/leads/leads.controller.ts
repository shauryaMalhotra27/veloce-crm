import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope } from '../../common/utils/response.util';
import {
  ConvertLeadSchema,
  CreateLeadSchema,
  LeadListQuerySchema,
  LeadsService,
  UpdateLeadSchema,
} from './leads.service';

@ApiTags('Leads')
@ApiBearerAuth()
@Controller('leads')
export class LeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @Get()
  async list(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(LeadListQuerySchema, HttpStatus.BAD_REQUEST))
    query: ReturnType<typeof LeadListQuerySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const { items, total } = await this.leadsService.list(auth.organizationId, query);
    return buildEnvelope(items, requestId, {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    });
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(CreateLeadSchema)) dto: ReturnType<typeof CreateLeadSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const lead = await this.leadsService.create(auth.organizationId, auth.userId, dto);
    return buildEnvelope(lead, requestId);
  }

  @Get(':id')
  async getById(@CurrentUser() auth: AuthContext, @Param('id') id: string, @RequestId() requestId: string) {
    const lead = await this.leadsService.getById(auth.organizationId, id);
    return buildEnvelope(lead, requestId);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateLeadSchema)) dto: ReturnType<typeof UpdateLeadSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const lead = await this.leadsService.update(auth.organizationId, auth.userId, auth.role, id, dto);
    return buildEnvelope(lead, requestId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async remove(@CurrentUser() auth: AuthContext, @Param('id') id: string): Promise<void> {
    await this.leadsService.softDelete(auth.organizationId, auth.userId, auth.role, id);
  }

  @Post(':id/convert')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async convert(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ConvertLeadSchema)) dto: ReturnType<typeof ConvertLeadSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const result = await this.leadsService.convert(auth.organizationId, auth.userId, id, dto);
    return buildEnvelope(result, requestId);
  }
}
