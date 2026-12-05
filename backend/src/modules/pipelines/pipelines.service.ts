import { HttpStatus, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';

export const UpdateStagesSchema = z.object({
  stages: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(1).max(80),
        winProbability: z.coerce.number().int().min(0).max(100),
        colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#2563EB'),
        isWonStage: z.boolean().default(false),
        isLostStage: z.boolean().default(false),
      }),
    )
    .min(2)
    .max(12),
});

@Injectable()
export class PipelinesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string) {
    return this.prisma.pipeline.findMany({
      where: { organizationId },
      include: {
        stages: { orderBy: { position: 'asc' } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async updateStages(organizationId: string, pipelineId: string, dto: z.infer<typeof UpdateStagesSchema>) {
    const pipeline = await this.prisma.pipeline.findFirst({
      where: { id: pipelineId, organizationId },
      include: { stages: true },
    });
    if (!pipeline) throw new AppException('NOT_FOUND', 'Pipeline not found.', HttpStatus.NOT_FOUND);

    const wonCount = dto.stages.filter((s) => s.isWonStage).length;
    const lostCount = dto.stages.filter((s) => s.isLostStage).length;
    if (wonCount === 0 || lostCount === 0) {
      throw new AppException(
        'INVALID_STAGE_CONFIGURATION',
        'Pipeline must include at least one Closed Won stage and one Closed Lost stage.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // Shift existing positions to negative temporary offsets to avoid unique constraint collisions
      for (const s of pipeline.stages) {
        await tx.pipelineStage.update({
          where: { id: s.id },
          data: { position: -(s.position + 100) },
        });
      }

      const incomingIds = new Set(dto.stages.map((s) => s.id).filter(Boolean));
      for (const existing of pipeline.stages) {
        if (!incomingIds.has(existing.id)) {
          const dealCount = await tx.deal.count({ where: { stageId: existing.id, deletedAt: null } });
          if (dealCount > 0) {
            throw new AppException(
              'STAGE_IN_USE',
              `Cannot remove stage "${existing.name}" because it still contains ${dealCount} deal(s).`,
              HttpStatus.CONFLICT,
            );
          }
          await tx.pipelineStage.delete({ where: { id: existing.id } });
        }
      }

      for (let i = 0; i < dto.stages.length; i++) {
        const s = dto.stages[i];
        const slug = s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `stage-${i}`;
        if (s.id) {
          await tx.pipelineStage.update({
            where: { id: s.id },
            data: {
              name: s.name,
              slug,
              position: i,
              winProbability: s.winProbability,
              colorHex: s.colorHex,
              isWonStage: s.isWonStage,
              isLostStage: s.isLostStage,
            },
          });
        } else {
          await tx.pipelineStage.create({
            data: {
              organizationId,
              pipelineId,
              name: s.name,
              slug,
              position: i,
              winProbability: s.winProbability,
              colorHex: s.colorHex,
              isWonStage: s.isWonStage,
              isLostStage: s.isLostStage,
            },
          });
        }
      }

      return tx.pipeline.findUnique({
        where: { id: pipelineId },
        include: { stages: { orderBy: { position: 'asc' } } },
      });
    });
  }
}
