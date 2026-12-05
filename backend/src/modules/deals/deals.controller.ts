import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope } from '../../common/utils/response.util';
import {
  CreateDealSchema,
  DealListQuerySchema,
  DealsService,
  MoveDealStageSchema,
  UpdateDealSchema,
} from './deals.service';

@ApiTags('Deals')
@ApiBearerAuth()
@Controller('deals')
export class DealsController {
  constructor(private readonly dealsService: DealsService) {}

  @Get()
  async list(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(DealListQuerySchema, HttpStatus.BAD_REQUEST))
    query: ReturnType<typeof DealListQuerySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const { items, total } = await this.dealsService.list(auth.organizationId, query);
    return buildEnvelope(items, requestId, {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    });
  }

  @Get('board')
  async getBoard(
    @CurrentUser() auth: AuthContext,
    @Query('pipelineId') pipelineId: string | undefined,
    @Query('ownerId') ownerId: string | undefined,
    @Query('search') search: string | undefined,
    @RequestId() requestId: string,
  ) {
    const board = await this.dealsService.getBoard(auth.organizationId, { pipelineId, ownerId, search });
    return buildEnvelope(board, requestId);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(CreateDealSchema)) dto: ReturnType<typeof CreateDealSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const deal = await this.dealsService.create(auth.organizationId, auth.userId, dto);
    return buildEnvelope(deal, requestId);
  }

  @Get(':id')
  async getById(@CurrentUser() auth: AuthContext, @Param('id') id: string, @RequestId() requestId: string) {
    const deal = await this.dealsService.getById(auth.organizationId, id);
    return buildEnvelope(deal, requestId);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateDealSchema)) dto: ReturnType<typeof UpdateDealSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const deal = await this.dealsService.update(auth.organizationId, id, dto);
    return buildEnvelope(deal, requestId);
  }

  @Patch(':id/stage')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async moveStage(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(MoveDealStageSchema)) dto: ReturnType<typeof MoveDealStageSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const deal = await this.dealsService.moveStage(auth.organizationId, auth.userId, id, dto);
    return buildEnvelope(deal, requestId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async remove(@CurrentUser() auth: AuthContext, @Param('id') id: string): Promise<void> {
    await this.dealsService.softDelete(auth.organizationId, auth.userId, auth.role, id);
  }
}
