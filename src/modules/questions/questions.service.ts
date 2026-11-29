import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { TaxonomyService } from '../taxonomy/taxonomy.service.js';
import type { CreateQuestionDto } from './dto/create-question.dto.js';
import type { GetQuestionsQueryDto } from './dto/get-questions-query.dto.js';
import type { CreateAnswerDto } from './dto/create-answer.dto.js';

/** Accept either the public question number ("123") or the internal id. */
function questionWhere(idOrNumber: string): Prisma.QuestionWhereUniqueInput {
  return /^\d+$/.test(idOrNumber)
    ? { questionNumber: Number(idOrNumber) }
    : { id: idOrNumber };
}

const tradeRef = { select: { slug: true, name: true } } as const;

export const ANONYMOUS_NAME = 'Anonymous';

/**
 * Who may see the real asker of a question: the asker themself and admins.
 * Everyone else gets "Anonymous" with no avatar or id when the asker hid their name.
 */
export function asker(
  q: {
    hideAuthorName: boolean;
    authorId: string;
    author: { name: string; avatarUrl?: string | null };
  },
  viewer?: { sub: string; role: string },
) {
  const isMine = !!viewer && viewer.sub === q.authorId;
  const reveal = !q.hideAuthorName || isMine || viewer?.role === 'ADMIN';
  return {
    authorName: reveal ? q.author.name : ANONYMOUS_NAME,
    authorAvatar: reveal ? (q.author.avatarUrl ?? undefined) : undefined,
    authorId: reveal ? q.authorId : undefined,
    hideAuthorName: q.hideAuthorName,
    isMine,
  };
}

@Injectable()
export class QuestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly taxonomy: TaxonomyService,
  ) {}

  /** `service: ServiceRef | null` for each question (Question.serviceSlug has no relation). */
  private async serviceRefs(slugs: (string | null)[]) {
    const wanted = [...new Set(slugs.filter((s): s is string => !!s))];
    const rows = wanted.length
      ? await this.prisma.service.findMany({
          where: { slug: { in: wanted } },
          select: { slug: true, name: true },
        })
      : [];
    const bySlug = new Map(rows.map((s) => [s.slug, s]));
    return (slug: string | null) => (slug ? (bySlug.get(slug) ?? null) : null);
  }

  // ── POST /questions ──────────────────────────────────────────────────────

  async createQuestion(authorId: string, dto: CreateQuestionDto) {
    let serviceSlug = dto.serviceSlug;
    if (dto.tradeSlug) {
      serviceSlug = (await this.taxonomy.requireTrade(dto.tradeSlug))
        .serviceSlug;
    } else if (serviceSlug) {
      await this.taxonomy.requireService(serviceSlug);
    }
    const question = await this.prisma.question.create({
      data: {
        authorId,
        title: dto.title,
        body: dto.body,
        tradeSlug: dto.tradeSlug,
        serviceSlug,
        hideAuthorName: dto.hideAuthorName ?? false,
      },
    });
    return { id: question.id, questionNumber: question.questionNumber };
  }

  // ── GET /questions ───────────────────────────────────────────────────────

  async getQuestions(
    query: GetQuestionsQueryDto,
    viewer?: { sub: string; role: string },
  ) {
    const {
      trade,
      authorId,
      sort = 'createdAt',
      order = 'desc',
      page = 1,
      perPage = 20,
    } = query;
    const service = query.service ?? query.serviceSlug;

    const where: Prisma.QuestionWhereInput = {
      ...(service ? { serviceSlug: service } : {}),
      ...(trade ? { tradeSlug: trade } : {}),
      ...(authorId ? { authorId } : {}),
      // Filtering by author must not unmask anonymous questions of someone else.
      ...(authorId && authorId !== viewer?.sub && viewer?.role !== 'ADMIN'
        ? { hideAuthorName: false }
        : {}),
    };

    const [total, questions] = await Promise.all([
      this.prisma.question.count({ where }),
      this.prisma.question.findMany({
        where,
        orderBy: { [sort]: order },
        skip: (page - 1) * perPage,
        take: perPage,
        include: {
          author: { select: { name: true, avatarUrl: true } },
          trade: tradeRef,
          answers: {
            select: { isBest: true },
          },
        },
      }),
    ]);
    const serviceOf = await this.serviceRefs(
      questions.map((q) => q.serviceSlug),
    );

    const data = questions.map((q) => ({
      id: q.id,
      questionNumber: q.questionNumber,
      title: q.title,
      body: q.body,
      serviceSlug: q.serviceSlug ?? undefined,
      tradeSlug: q.tradeSlug ?? undefined,
      trade: q.trade,
      service: serviceOf(q.serviceSlug),
      ...asker(q, viewer),
      answerCount: q.answerCount,
      hasBestAnswer: q.answers.some((a) => a.isBest),
      createdAt: q.createdAt.toISOString(),
    }));

    return {
      data,
      meta: {
        page,
        perPage,
        total,
        totalPages: Math.ceil(total / perPage),
      },
    };
  }

  // ── GET /questions/:id ────────────────────────────────────────────────────

  async getQuestion(id: string, viewer?: { sub: string; role: string }) {
    const currentUserId = viewer?.sub;
    const question = await this.prisma.question.findUnique({
      where: questionWhere(id),
      include: {
        author: { select: { name: true, avatarUrl: true } },
        trade: tradeRef,
        answers: {
          orderBy: [
            { isBest: 'desc' },
            { likesCount: 'desc' },
            { createdAt: 'asc' },
          ],
          include: {
            author: {
              select: {
                name: true,
                avatarUrl: true,
                tradespersonProfile: {
                  select: {
                    username: true,
                    trades: {
                      select: { trade: { select: { name: true } } },
                      orderBy: { createdAt: 'asc' },
                      take: 1,
                    },
                  },
                },
              },
            },
            likes: {
              where: currentUserId
                ? { userId: currentUserId }
                : { userId: '__none__' },
              select: { id: true },
            },
          },
        },
      },
    });

    if (!question) throw new NotFoundException('Question not found');
    const serviceOf = await this.serviceRefs([question.serviceSlug]);

    return {
      id: question.id,
      questionNumber: question.questionNumber,
      title: question.title,
      body: question.body,
      serviceSlug: question.serviceSlug ?? undefined,
      tradeSlug: question.tradeSlug ?? undefined,
      trade: question.trade,
      service: serviceOf(question.serviceSlug),
      ...asker(question, viewer),
      createdAt: question.createdAt.toISOString(),
      answers: question.answers.map((a) => ({
        id: a.id,
        authorId: a.authorId,
        authorName: a.author.name,
        authorAvatar: a.author.avatarUrl ?? undefined,
        authorUsername: a.author.tradespersonProfile?.username ?? undefined,
        // First trade they listed, as a short label next to the answer.
        authorTrade:
          a.author.tradespersonProfile?.trades[0]?.trade.name ?? undefined,
        body: a.body,
        isBest: a.isBest,
        likesCount: a.likesCount,
        likedByMe: currentUserId ? a.likes.length > 0 : false,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  // ── POST /questions/:id/answers ───────────────────────────────────────────

  async createAnswer(
    questionId: string,
    authorId: string,
    dto: CreateAnswerDto,
  ) {
    // The web links questions by number (/questions/123), so resolve either form.
    const question = await this.prisma.question.findUnique({
      where: questionWhere(questionId),
    });
    if (!question) throw new NotFoundException('Question not found');

    const [answer] = await this.prisma.$transaction([
      this.prisma.answer.create({
        data: {
          questionId: question.id,
          authorId,
          body: dto.body,
        },
      }),
      this.prisma.question.update({
        where: { id: question.id },
        data: { answerCount: { increment: 1 } },
      }),
    ]);

    if (question.authorId !== authorId) {
      void this.notifications.notify({
        userId: question.authorId,
        type: 'NEW_ANSWER',
        title: `New answer to "${question.title}"`,
        linkUrl: `/questions/${question.questionNumber}`,
        email: {
          subject: 'A tradesperson answered your question',
          paragraphs: [`Your question "${question.title}" has a new answer.`],
          ctaLabel: 'Read the answer',
        },
      });
    }

    return { id: answer.id, questionId: question.id };
  }

  // ── POST /answers/:id/like ─────────────────────────────────────────────────

  async toggleAnswerLike(answerId: string, userId: string) {
    const answer = await this.prisma.answer.findUnique({
      where: { id: answerId },
    });
    if (!answer) throw new NotFoundException('Answer not found');

    // Prevent author from liking their own answer
    if (answer.authorId === userId) {
      throw new ForbiddenException('You cannot like your own answer');
    }

    const existing = await this.prisma.answerLike.findUnique({
      where: { answerId_userId: { answerId, userId } },
    });

    if (existing) {
      // Unlike
      await this.prisma.$transaction([
        this.prisma.answerLike.delete({
          where: { answerId_userId: { answerId, userId } },
        }),
        this.prisma.answer.update({
          where: { id: answerId },
          data: { likesCount: { decrement: 1 } },
        }),
      ]);
      const updated = await this.prisma.answer.findUniqueOrThrow({
        where: { id: answerId },
        select: { likesCount: true },
      });
      return { liked: false, likesCount: updated.likesCount };
    } else {
      // Like
      await this.prisma.$transaction([
        this.prisma.answerLike.create({
          data: { answerId, userId },
        }),
        this.prisma.answer.update({
          where: { id: answerId },
          data: { likesCount: { increment: 1 } },
        }),
      ]);
      const updated = await this.prisma.answer.findUniqueOrThrow({
        where: { id: answerId },
        select: { likesCount: true },
      });
      return { liked: true, likesCount: updated.likesCount };
    }
  }

  // ── PATCH /answers/:id — edit (only by author, only if no likes) ───────────

  async editAnswer(answerId: string, userId: string, body: string) {
    const answer = await this.prisma.answer.findUnique({
      where: { id: answerId },
    });
    if (!answer) throw new NotFoundException('Answer not found');
    if (answer.authorId !== userId) {
      throw new ForbiddenException('You can only edit your own answers');
    }
    if (answer.likesCount > 0) {
      throw new BadRequestException(
        'Cannot edit an answer that has been liked',
      );
    }

    const updated = await this.prisma.answer.update({
      where: { id: answerId },
      data: { body },
    });
    return { id: updated.id };
  }

  // ── DELETE /answers/:id — delete (only by author, any time) ───────────────

  async deleteAnswer(answerId: string, userId: string) {
    const answer = await this.prisma.answer.findUnique({
      where: { id: answerId },
    });
    if (!answer) throw new NotFoundException('Answer not found');
    if (answer.authorId !== userId) {
      throw new ForbiddenException('You can only delete your own answers');
    }

    await this.prisma.$transaction([
      this.prisma.answer.delete({ where: { id: answerId } }),
      this.prisma.question.update({
        where: { id: answer.questionId },
        data: { answerCount: { decrement: 1 } },
      }),
    ]);
  }

  // ── PATCH /answers/:id/best ────────────────────────────────────────────────

  async markBestAnswer(answerId: string, userId: string) {
    const answer = await this.prisma.answer.findUnique({
      where: { id: answerId },
      include: { question: { select: { authorId: true } } },
    });
    if (!answer) throw new NotFoundException('Answer not found');
    if (answer.question.authorId !== userId) {
      throw new ForbiddenException(
        'Only the question author can mark the best answer',
      );
    }

    await this.prisma.$transaction([
      // Unset previous best answer on this question
      this.prisma.answer.updateMany({
        where: { questionId: answer.questionId, isBest: true },
        data: { isBest: false },
      }),
      // Set this answer as best
      this.prisma.answer.update({
        where: { id: answerId },
        data: { isBest: true },
      }),
    ]);
  }
}
