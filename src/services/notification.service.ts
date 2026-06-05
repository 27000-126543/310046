import prisma from '../config/prisma';
import cron from 'node-cron';

export class NotificationService {
  async createNotification(
    userId: string,
    type: string,
    title: string,
    content: string
  ): Promise<void> {
    await prisma.notification.create({
      data: {
        userId,
        type,
        title,
        content,
      },
    });
  }

  async sendEventReminder(eventId: string): Promise<number> {
    const tickets = await prisma.ticket.findMany({
      where: {
        eventId,
        status: { in: ['SOLD', 'TRANSFERRED'] },
        userId: { not: null },
      },
      include: {
        user: { select: { id: true, phone: true, name: true } },
        event: { select: { name: true, startTime: true, venue: { select: { name: true, address: true } } } },
        zone: { select: { name: true } },
        seatMap: { select: { row: true, seatNumber: true } },
      },
    });

    for (const ticket of tickets) {
      const seatInfo = ticket.seatMap
        ? `${ticket.zone?.name} ${ticket.seatMap.row}排${ticket.seatMap.seatNumber}座`
        : ticket.zone?.name || '';

      const content = `【活动提醒】您购买的「${ticket.event.name}」将于明天${ticket.event.startTime.toLocaleString('zh-CN')}开始。
场馆：${ticket.event.venue.name}
地址：${ticket.event.venue.address}
座位：${seatInfo}
入场通道：${ticket.assignedEntrance || 'A入口'}
请提前到场，出示电子票入场。`;

      await this.createNotification(
        ticket.userId!,
        'EVENT_REMINDER',
        `活动即将开始：${ticket.event.name}`,
        content
      );

      console.log(`发送提醒短信给 ${ticket.user?.phone}: ${content}`);
    }

    return tickets.length;
  }

  async sendTicketStatusNotification(
    userId: string,
    ticketId: string,
    status: string,
    eventName: string
  ): Promise<void> {
    const statusText: Record<string, string> = {
      SOLD: '购票成功',
      USED: '已核销',
      REFUNDED: '已退票',
      TRANSFERRED: '已转赠',
    };

    await this.createNotification(
      userId,
      'TICKET_STATUS',
      `票券${statusText[status] || '状态变更'}`,
      `您的「${eventName}」票券状态已变更为：${statusText[status] || status}，票券ID：${ticketId}`
    );
  }

  async sendOrderStatusNotification(
    userId: string,
    orderId: string,
    status: string,
    amount: number
  ): Promise<void> {
    const statusText: Record<string, string> = {
      PENDING: '待支付',
      PAID: '支付成功',
      CANCELLED: '已取消',
      REFUNDED: '已退款',
    };

    await this.createNotification(
      userId,
      'ORDER_STATUS',
      `订单${statusText[status] || '状态变更'}`,
      `您的订单(${orderId})状态已变更为：${statusText[status] || status}，金额：¥${amount}`
    );
  }

  startReminderScheduler() {
    cron.schedule('0 9 * * *', async () => {
      console.log('执行活动提醒任务...');

      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const dayAfterTomorrow = new Date(tomorrow);
      dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 1);

      const events = await prisma.event.findMany({
        where: {
          startTime: {
            gte: tomorrow,
            lt: dayAfterTomorrow,
          },
          status: 'PUBLISHED',
        },
      });

      for (const event of events) {
        const count = await this.sendEventReminder(event.id);
        console.log(`活动「${event.name}」已发送 ${count} 条提醒`);
      }
    });

    console.log('活动提醒定时任务已启动');
  }
}

export const notificationService = new NotificationService();
