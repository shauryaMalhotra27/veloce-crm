import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope, PaginationQuerySchema } from '../../common/utils/response.util';
import { CompaniesService, CreateCompanySchema, UpdateCompanySchema } from './companies.service';

@ApiTags('Companies')
@ApiBearerAuth()
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Get()
  async list(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(PaginationQuerySchema, HttpStatus.BAD_REQUEST))
    query: ReturnType<typeof PaginationQuerySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const { items, total } = await this.companiesService.list(auth.organizationId, query);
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
    @Body(new ZodValidationPipe(CreateCompanySchema)) dto: ReturnType<typeof CreateCompanySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const company = await this.companiesService.create(auth.organizationId, auth.userId, dto);
    return buildEnvelope(company, requestId);
  }

  @Get(':id')
  async getById(@CurrentUser() auth: AuthContext, @Param('id') id: string, @RequestId() requestId: string) {
    const company = await this.companiesService.getById(auth.organizationId, id);
    return buildEnvelope(company, requestId);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateCompanySchema)) dto: ReturnType<typeof UpdateCompanySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const company = await this.companiesService.update(auth.organizationId, id, dto);
    return buildEnvelope(company, requestId);
  }
}
