import { Response } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/auth.middleware';
import { riskService } from '../services/risk.service';
import { ticketService } from '../services/ticket.service';
import { AppError } from '../middleware/error.middleware';

export class OrderController {
  async assessRiskBeforePurchase(req: AuthRequest, res: Response) {
    const { ticketCount } = req.body;

    const assessment = await riskService.assessUserRisk(req.user!.id, Number(ticketCount));

    res.json({
      success: true,
      data: assessment,
    });
  }

  async createOrder(req: AuthRequest, res: Response) {
    const { eventId, ticketIds, ticketCount } = req.body;

    if (!eventId || !ticketIds || ticketIds.length === 0) {
      throw new AppError('缺少必要参数', 400);
    }

    const userId = req.user!.id;
    const count = ticketIds.length;

    const riskAssessment = await riskService.assessUserRisk(userId, count);

    if (riskAssessment.requiresVerification) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user?.isVerified) {
        throw new AppError('高风险用户需先完成实名认证', 403);
      }
    }

    if (count > riskAssessment.maxTicketsPerPurchase) {
      throw new AppError(
        `单次购票数量超过限制，当前风险等级限制为${riskAssessment.maxTicketsPerPurchase}张`,
        400
      );
    }

    const tickets = await prisma.ticket.findMany({
      where: {
        id: { in: ticketIds },
        eventId,
        status: 'AVAILABLE',
      },
      include: { ticketType: true },
    });

    if (tickets.length !== ticketIds.length) {
      throw new AppError('部分票券已被售出或锁定', 400);
    }

    const totalAmount = tickets.reduce((sum, t) => sum + Number(t.price), 0);

    await ticketService.lockTickets(ticketIds, userId);

    const order = await prisma.order.create({
      data: {
        userId,
        eventId,
        totalAmount,
        status: 'PENDING',
        items: {
          create: tickets.map((t) => ({
            ticketId: t.id,
            price: t.price,
          })),
        },
      },
      include: {
        items: {
          include: {
            ticket: {
              include: {
                zone: true,
                seatMap: true,
              },
            },
          },
        },
      },
    });

    setTimeout(async () => {
      const pendingOrder = await prisma.order.findUnique({
        where: { id: order.id },
        select: { status: true },
      });
      if (pendingOrder?.status === 'PENDING') {
        await ticketService.unlockTickets(ticketIds);
        await prisma.order.update({
          where: { id: order.id },
          data: { status: 'CANCELLED' },
        });
      }
    }, 15 * 60 * 1000);

    res.status(201).json({
      success: true,
      data: {
        order,
        riskAssessment,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
  }

  async confirmPayment(req: AuthRequest, res: Response) {
    const { orderId, paymentMethod, transactionId } = req.body;

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!order) {
      throw new AppError('订单不存在', 404);
    }

    if (order.userId !== req.user!.id) {
      throw new AppError('无权限操作此订单', 403);
    }

    if (order.status !== 'PENDING') {
      throw new AppError('订单状态不正确', 400);
    }

    await prisma.payment.create({
      data: {
        orderId,
        amount: order.totalAmount,
        method: paymentMethod,
        transactionId,
        status: 'COMPLETED',
        paidAt: new Date(),
      },
    });

    await prisma.order.update({
      where: { id: orderId },
      data: { status: 'PAID' },
    });

    for (const item of order.items) {
      await ticketService.confirmTicketSale(item.ticketId, order.userId);
    }

    await prisma.user.update({
      where: { id: order.userId },
      data: { totalPurchases: { increment: 1 } },
    });

    const ticketIds = order.items.map((item) => item.ticketId);
    const tickets = await prisma.ticket.findMany({
      where: { id: { in: ticketIds } },
      include: {
        zone: true,
        seatMap: true,
        event: true,
      },
    });

    res.json({
      success: true,
      data: {
        order: { ...order, status: 'PAID' },
        tickets,
      },
      message: '购票成功，请查收电子票',
    });
  }

  async getOrderById(req: AuthRequest, res: Response) {
    const { id } = req.params;

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            ticket: {
              include: {
                ticketType: true,
                zone: true,
                seatMap: true,
              },
            },
          },
        },
        payment: true,
        event: {
          select: { name: true, startTime: true, venue: { select: { name: true, address: true } } },
        },
      },
    });

    if (!order) {
      throw new AppError('订单不存在', 404);
    }

    if (order.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError('无权限查看此订单', 403);
    }

    res.json({
      success: true,
      data: order,
    });
  }

  async getUserOrders(req: AuthRequest, res: Response) {
    const { page = 1, limit = 10, status } = req.query;
    const userId = req.user!.id;

    const where: any = { userId };
    if (status) where.status = status;

    const orders = await prisma.order.findMany({
      where,
      include: {
        event: { select: { name: true, startTime: true } },
        _count: { select: { items: true } },
      },
      skip: (Number(page) - 1) * Number(limit),
      take: Number(limit),
      orderBy: { createdAt: 'desc' },
    });

    const total = await prisma.order.count({ where });

    res.json({
      success: true,
      data: orders,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / Number(limit)),
      },
    });
  }

  async requestRefund(req: AuthRequest, res: Response) {
    const { orderId, reason } = req.body;

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { ticket: true } } },
    });

    if (!order) {
      throw new AppError('订单不存在', 404);
    }

    if (order.userId !== req.user!.id) {
      throw new AppError('无权限操作此订单', 403);
    }

    if (order.status !== 'PAID') {
      throw new AppError('只有已支付订单可以申请退票', 400);
    }

    await prisma.order.update({
      where: { id: orderId },
      data: { status: 'REFUNDED' },
    });

    for (const item of order.items) {
      await prisma.ticket.update({
        where: { id: item.ticketId },
        data: { status: 'REFUNDED' },
      });

      await prisma.seatMap.updateMany({
        where: { ticket: { id: item.ticketId } },
        data: { isAvailable: true },
      });
    }

    await prisma.user.update({
      where: { id: order.userId },
      data: { refundCount: { increment: 1 } },
    });

    res.json({
      success: true,
      message: '退票申请已提交',
    });
  }
}

export const orderController = new OrderController();
