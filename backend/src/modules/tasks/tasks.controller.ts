import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope } from '../../common/utils/response.util';
import { CreateTaskSchema, TaskQuerySchema, TasksService, UpdateTaskSchema } from './tasks.service';

@ApiTags('Tasks')
@ApiBearerAuth()
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  async list(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(TaskQuerySchema, HttpStatus.BAD_REQUEST))
    query: ReturnType<typeof TaskQuerySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const items = await this.tasksService.list(auth.organizationId, query);
    return buildEnvelope(items, requestId);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(CreateTaskSchema)) dto: ReturnType<typeof CreateTaskSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const task = await this.tasksService.create(auth.organizationId, auth.userId, dto);
    return buildEnvelope(task, requestId);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateTaskSchema)) dto: ReturnType<typeof UpdateTaskSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const task = await this.tasksService.update(auth.organizationId, auth.userId, id, dto);
    return buildEnvelope(task, requestId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async remove(@CurrentUser() auth: AuthContext, @Param('id') id: string): Promise<void> {
    await this.tasksService.remove(auth.organizationId, auth.userId, auth.role, id);
  }
}
