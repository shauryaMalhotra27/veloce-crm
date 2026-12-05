import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope } from '../../common/utils/response.util';
import { PipelinesService, UpdateStagesSchema } from './pipelines.service';

@ApiTags('Pipelines')
@ApiBearerAuth()
@Controller('pipelines')
export class PipelinesController {
  constructor(private readonly pipelinesService: PipelinesService) {}

  @Get()
  async list(@CurrentUser() auth: AuthContext, @RequestId() requestId: string) {
    const pipelines = await this.pipelinesService.list(auth.organizationId);
    return buildEnvelope(pipelines, requestId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/stages')
  async updateStages(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateStagesSchema)) dto: ReturnType<typeof UpdateStagesSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const pipeline = await this.pipelinesService.updateStages(auth.organizationId, id, dto);
    return buildEnvelope(pipeline, requestId);
  }
}
