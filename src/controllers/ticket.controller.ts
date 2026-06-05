import { Response, NextFunction } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/auth.middleware';
import { ticketService } from '../services/ticket.service';
import { AppError } from '../middleware/error.middleware';

export class TicketController {
  async getNavigationGuide(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { ticketId } = req.params;

      const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
      if (!ticket) {
        throw new AppError('票券不存在', 404);
      }

      if (ticket.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
        throw new AppError('无权限查看此票券', 403);
      }

      const guide = await ticketService.generateNavigationGuide(ticketId);

      res.json({
        success: true,
        data: guide,
      });
    } catch (error) {
      next(error);
    }
  }

  async getMyTickets(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { page = 1, limit = 10, status } = req.query;
      const userId = req.user!.id;

      const where: any = { userId };
      if (status) where.status = status;

      const tickets = await prisma.ticket.findMany({
        where,
        include: {
          event: {
            select: {
              name: true,
              startTime: true,
              endTime: true,
              venue: { select: { name: true, address: true } },
            },
          },
          ticketType: true,
          zone: true,
          seatMap: true,
        },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
      });

      const total = await prisma.ticket.count({ where });

      res.json({
        success: true,
        data: tickets,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total,
          pages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async getTicketDetail(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      const ticket = await prisma.ticket.findUnique({
        where: { id },
        include: {
          event: {
            include: {
              venue: { include: { entrances: true } },
            },
          },
          ticketType: true,
          zone: true,
          seatMap: true,
          user: { select: { name: true, phone: true } },
        },
      });

      if (!ticket) {
        throw new AppError('票券不存在', 404);
      }

      if (ticket.userId !== req.user!.id && req.user!.role !== 'ADMIN' && req.user!.role !== 'STAFF') {
        throw new AppError('无权限查看此票券', 403);
      }

      res.json({
        success: true,
        data: ticket,
      });
    } catch (error) {
      next(error);
    }
  }

  async transferTicket(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { ticketId, toPhone } = req.body;

      const ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        include: { event: { select: { startTime: true } } },
      });

      if (!ticket) {
        throw new AppError('票券不存在', 404);
      }

      if (ticket.userId !== req.user!.id) {
        throw new AppError('无权限转赠此票券', 403);
      }

      if (ticket.status !== 'SOLD' && ticket.status !== 'TRANSFERRED') {
        throw new AppError('票券状态不可转赠', 400);
      }

      if (ticket.transferCount >= ticket.maxTransfers) {
        throw new AppError('已达到最大转赠次数', 400);
      }

      if (new Date() > ticket.event.startTime) {
        throw new AppError('活动已开始，无法转赠', 400);
      }

      const toUser = await prisma.user.findUnique({ where: { phone: toPhone } });
      if (!toUser) {
        throw new AppError('接收人不存在，请先注册', 404);
      }

      await prisma.$transaction([
        prisma.transfer.create({
          data: {
            ticketId,
            fromUserId: req.user!.id,
            toUserId: toUser.id,
            status: 'COMPLETED',
            transferTime: new Date(),
          },
        }),
        prisma.ticket.update({
          where: { id: ticketId },
          data: {
            userId: toUser.id,
            status: 'TRANSFERRED',
            transferCount: ticket.transferCount + 1,
          },
        }),
      ]);

      res.json({
        success: true,
        message: '转赠成功',
      });
    } catch (error) {
      next(error);
    }
  }

  async verifyTicket(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { ticketId } = req.body;

      const ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        include: {
          event: { select: { id: true, name: true, startTime: true, endTime: true } },
          seatMap: true,
        },
      });

      if (!ticket) {
        throw new AppError('票券不存在', 404);
      }

      if (ticket.status === 'USED') {
        throw new AppError('票券已使用', 400);
      }

      if (ticket.status !== 'SOLD' && ticket.status !== 'TRANSFERRED') {
        throw new AppError('票券状态无效', 400);
      }

      await prisma.ticket.update({
        where: { id: ticketId },
        data: {
          status: 'USED',
          usedAt: new Date(),
        },
      });

      res.json({
        success: true,
        data: ticket,
        message: '验票成功',
      });
    } catch (error) {
      next(error);
    }
  }

  async getAvailableTickets(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { eventId, zoneId } = req.query;

      if (!eventId) {
        throw new AppError('活动ID不能为空', 400);
      }

      const tickets = await ticketService.getAvailableTickets(
        eventId as string,
        zoneId as string | undefined
      );

      res.json({
        success: true,
        data: tickets,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const ticketController = new TicketController();
