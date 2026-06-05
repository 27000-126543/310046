import prisma from '../config/prisma';

export interface DashboardStats {
  totalEvents: number;
  totalTicketsSold: number;
  totalRevenue: number;
  avgOccupancyRate: number;
  refundRate: number;
  complaintCount: number;
}

export interface EventPerformance {
  eventId: string;
  eventName: string;
  venueName: string;
  startTime: Date;
  totalTickets: number;
  soldTickets: number;
  soldRate: number;
  usedTickets: number;
  checkInRate: number;
  refundedTickets: number;
  refundRate: number;
  revenue: number;
  complaintCount: number;
}

export interface ExportReportParams {
  startDate?: Date;
  endDate?: Date;
  venueId?: string;
  eventId?: string;
  format: 'csv' | 'json';
}

export class DashboardService {
  async getOverallStats(venueId?: string): Promise<DashboardStats> {
    const where: any = {};
    if (venueId) where.venueId = venueId;

    const events = await prisma.event.findMany({
      where,
      include: {
        tickets: true,
        orders: true,
      },
    });

    const totalTicketsSold = events.reduce(
      (sum, e) =>
        sum + e.tickets.filter((t) => ['SOLD', 'USED', 'TRANSFERRED'].includes(t.status)).length,
      0
    );

    const totalRevenue = events.reduce(
      (sum, e) =>
        sum +
        e.orders
          .filter((o) => o.status === 'PAID')
          .reduce((s, o) => s + Number(o.totalAmount), 0),
      0
    );

    const totalTickets = events.reduce((sum, e) => sum + e.tickets.length, 0);
    const totalRefunded = events.reduce(
      (sum, e) => sum + e.tickets.filter((t) => t.status === 'REFUNDED').length,
      0
    );

    const totalUsed = events.reduce(
      (sum, e) => sum + e.tickets.filter((t) => t.status === 'USED').length,
      0
    );

    const complaints = await prisma.complaint.count({
      where: venueId ? { event: { venueId } } : {},
    });

    return {
      totalEvents: events.length,
      totalTicketsSold,
      totalRevenue,
      avgOccupancyRate: totalTickets > 0 ? (totalUsed / totalTickets) * 100 : 0,
      refundRate: totalTickets > 0 ? (totalRefunded / totalTickets) * 100 : 0,
      complaintCount: complaints,
    };
  }

  async getEventPerformance(venueId?: string): Promise<EventPerformance[]> {
    const where: any = {};
    if (venueId) where.venueId = venueId;

    const events = await prisma.event.findMany({
      where,
      include: {
        venue: { select: { name: true } },
        tickets: true,
        complaints: true,
        orders: { where: { status: 'PAID' } },
      },
      orderBy: { startTime: 'desc' },
    });

    return events.map((event) => {
      const totalTickets = event.tickets.length;
      const soldTickets = event.tickets.filter((t) =>
        ['SOLD', 'USED', 'TRANSFERRED'].includes(t.status)
      ).length;
      const usedTickets = event.tickets.filter((t) => t.status === 'USED').length;
      const refundedTickets = event.tickets.filter((t) => t.status === 'REFUNDED').length;
      const revenue = event.orders.reduce((sum, o) => sum + Number(o.totalAmount), 0);

      return {
        eventId: event.id,
        eventName: event.name,
        venueName: event.venue.name,
        startTime: event.startTime,
        totalTickets,
        soldTickets,
        soldRate: totalTickets > 0 ? (soldTickets / totalTickets) * 100 : 0,
        usedTickets,
        checkInRate: soldTickets > 0 ? (usedTickets / soldTickets) * 100 : 0,
        refundedTickets,
        refundRate: totalTickets > 0 ? (refundedTickets / totalTickets) * 100 : 0,
        revenue,
        complaintCount: event.complaints.length,
      };
    });
  }

  async getTicketStatusBreakdown(eventId: string): Promise<any> {
    const tickets = await prisma.ticket.findMany({
      where: { eventId },
      include: { ticketType: true },
    });

    const statusCount: Record<string, number> = {};
    const typeCount: Record<string, number> = {};

    for (const ticket of tickets) {
      statusCount[ticket.status] = (statusCount[ticket.status] || 0) + 1;
      typeCount[ticket.ticketType.name] = (typeCount[ticket.ticketType.name] || 0) + 1;
    }

    return {
      byStatus: statusCount,
      byType: typeCount,
      total: tickets.length,
    };
  }

  async exportReport(params: ExportReportParams): Promise<string | any[]> {
    const where: any = {};

    if (params.startDate) {
      where.createdAt = { gte: params.startDate };
    }
    if (params.endDate) {
      where.createdAt = { ...where.createdAt, lte: params.endDate };
    }
    if (params.venueId) {
      where.venueId = params.venueId;
    }
    if (params.eventId) {
      where.id = params.eventId;
    }

    const events = await prisma.event.findMany({
      where,
      include: {
        venue: { select: { name: true } },
        organizer: { select: { name: true } },
        _count: {
          select: {
            tickets: true,
            orders: true,
            complaints: true,
          },
        },
      },
    });

    const reportData = events.map((event) => ({
      活动ID: event.id,
      活动名称: event.name,
      场馆: event.venue.name,
      主办方: event.organizer.name,
      开始时间: event.startTime.toISOString(),
      结束时间: event.endTime.toISOString(),
      状态: event.status,
      票价: event.basePrice.toString(),
      总票数: event._count.tickets,
      订单数: event._count.orders,
      投诉数: event._count.complaints,
    }));

    if (params.format === 'csv') {
      return this.generateCSV(reportData);
    }

    return reportData;
  }

  private generateCSV(data: any[]): string {
    if (data.length === 0) return '';

    const headers = Object.keys(data[0]);
    const csvRows = [
      headers.join(','),
      ...data.map((row) =>
        headers
          .map((h) => {
            const value = row[h];
            return typeof value === 'string' && value.includes(',') ? `"${value}"` : value;
          })
          .join(',')
      ),
    ];

    return csvRows.join('\n');
  }

  async getRealTimeUpdates(eventId: string): Promise<any> {
    const [tickets, orders, flowRecords] = await Promise.all([
      prisma.ticket.findMany({
        where: { eventId },
        select: { status: true },
      }),
      prisma.order.findMany({
        where: { eventId },
        select: { status: true, totalAmount: true },
      }),
      prisma.flowRecord.findMany({
        where: { eventId },
        orderBy: { recordedAt: 'desc' },
        take: 10,
      }),
    ]);

    const statusCount: Record<string, number> = {};
    for (const ticket of tickets) {
      statusCount[ticket.status] = (statusCount[ticket.status] || 0) + 1;
    }

    const totalRevenue = orders
      .filter((o) => o.status === 'PAID')
      .reduce((sum, o) => sum + Number(o.totalAmount), 0);

    return {
      ticketStatus: statusCount,
      totalRevenue,
      paidOrders: orders.filter((o) => o.status === 'PAID').length,
      recentFlowRecords: flowRecords,
      lastUpdate: new Date(),
    };
  }
}

export const dashboardService = new DashboardService();
