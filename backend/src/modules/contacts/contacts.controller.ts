import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope, PaginationQuerySchema } from '../../common/utils/response.util';
import { ContactsService, CreateContactSchema, UpdateContactSchema } from './contacts.service';

@ApiTags('Contacts')
@ApiBearerAuth()
@Controller('contacts')
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @Get()
  async list(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(PaginationQuerySchema, HttpStatus.BAD_REQUEST))
    query: ReturnType<typeof PaginationQuerySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const { items, total } = await this.contactsService.list(auth.organizationId, query);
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
    @Body(new ZodValidationPipe(CreateContactSchema)) dto: ReturnType<typeof CreateContactSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const contact = await this.contactsService.create(auth.organizationId, auth.userId, dto);
    return buildEnvelope(contact, requestId);
  }

  @Get(':id')
  async getById(@CurrentUser() auth: AuthContext, @Param('id') id: string, @RequestId() requestId: string) {
    const contact = await this.contactsService.getById(auth.organizationId, id);
    return buildEnvelope(contact, requestId);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateContactSchema)) dto: ReturnType<typeof UpdateContactSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const contact = await this.contactsService.update(auth.organizationId, id, dto);
    return buildEnvelope(contact, requestId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async remove(@CurrentUser() auth: AuthContext, @Param('id') id: string): Promise<void> {
    await this.contactsService.softDelete(auth.organizationId, auth.userId, auth.role, id);
  }
}
