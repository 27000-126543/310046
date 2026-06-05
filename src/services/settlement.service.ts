import prisma from '../config/prisma';

export interface SettlementConfig {
  venuePercentage: number;
  organizerPercentage: number;
  platformPercentage: number;
}

export interface SettlementBreakdown {
  ticketTypeId: string;
  ticketTypeName: string;
  zoneId?: string;
  zoneName?: string;
  ticketCount: number;
  revenue: number;
  venueAmount: number;
  organizerAmount: number;
  platformAmount: number;
}

export interface SettlementResult {
  settlementId: string;
  totalRevenue: number;
  venueShare: number;
  organizerShare: number;
  platformShare: number;
  breakdown: SettlementBreakdown[];
}

export class SettlementService {
  private defaultConfig: SettlementConfig = {
    venuePercentage: 40,
    organizerPercentage: 50,
    platformPercentage: 10,
  };

  async calculateSettlement(eventId: string): Promise<SettlementResult> {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: {
        venue: true,
        ticketTypes: true,
        tickets: {
          where: { status: { in: ['SOLD', 'USED', 'TRANSFERRED'] } },
          include: {
            ticketType: true,
            zone: true,
          },
        },
      },
    });

    if (!event) {
      throw new Error('活动不存在');
    }

    const config = this.getSettlementConfig();

    const breakdownMap = new Map<string, SettlementBreakdown>();
    let totalRevenue = 0;

    for (const ticket of event.tickets) {
      const key = `${ticket.ticketTypeId}-${ticket.zoneId || 'default'}`;
      const price = Number(ticket.price);
      totalRevenue += price;

      if (!breakdownMap.has(key)) {
        breakdownMap.set(key, {
          ticketTypeId: ticket.ticketTypeId,
          ticketTypeName: ticket.ticketType.name,
          zoneId: ticket.zoneId || undefined,
          zoneName: ticket.zone?.name,
          ticketCount: 0,
          revenue: 0,
          venueAmount: 0,
          organizerAmount: 0,
          platformAmount: 0,
        });
      }

      const breakdown = breakdownMap.get(key)!;
      breakdown.ticketCount += 1;
      breakdown.revenue += price;
      breakdown.venueAmount += this.calculateShare(price, config.venuePercentage);
      breakdown.organizerAmount += this.calculateShare(price, config.organizerPercentage);
      breakdown.platformAmount += this.calculateShare(price, config.platformPercentage);
    }

    const breakdown = Array.from(breakdownMap.values());

    const venueShare = breakdown.reduce((sum, b) => sum + b.venueAmount, 0);
    const organizerShare = breakdown.reduce((sum, b) => sum + b.organizerAmount, 0);
    const platformShare = breakdown.reduce((sum, b) => sum + b.platformAmount, 0);

    const settlement = await prisma.settlement.create({
      data: {
        eventId,
        venueId: event.venueId,
        totalRevenue,
        venueShare,
        organizerShare,
        platformShare,
        venuePercentage: config.venuePercentage,
        organizerPercentage: config.organizerPercentage,
        platformPercentage: config.platformPercentage,
        status: 'PENDING',
        details: {
          create: breakdown.map((b) => ({
            ticketTypeId: b.ticketTypeId,
            zoneId: b.zoneId,
            ticketCount: b.ticketCount,
            revenue: b.revenue,
            venueAmount: b.venueAmount,
            organizerAmount: b.organizerAmount,
            platformAmount: b.platformAmount,
          })),
        },
      },
      include: { details: true },
    });

    return {
      settlementId: settlement.id,
      totalRevenue,
      venueShare,
      organizerShare,
      platformShare,
      breakdown,
    };
  }

  private calculateShare(amount: number, percentage: number): number {
    return Number((amount * percentage / 100).toFixed(2));
  }

  private getSettlementConfig(): SettlementConfig {
    return this.defaultConfig;
  }

  async confirmSettlement(settlementId: string): Promise<void> {
    await prisma.settlement.update({
      where: { id: settlementId },
      data: {
        status: 'COMPLETED',
        settledAt: new Date(),
      },
    });
  }

  async getSettlementByEvent(eventId: string): Promise<any> {
    const settlements = await prisma.settlement.findMany({
      where: { eventId },
      include: {
        details: {
          include: {
            ticketType: true,
            zone: true,
          },
        },
        venue: { select: { name: true } },
        event: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return settlements;
  }

  async getVenueSettlements(venueId: string): Promise<any> {
    const settlements = await prisma.settlement.findMany({
      where: { venueId },
      include: {
        event: { select: { name: true, startTime: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const summary = {
      totalSettlements: settlements.length,
      totalRevenue: settlements.reduce((sum, s) => sum + Number(s.totalRevenue), 0),
      totalVenueShare: settlements.reduce((sum, s) => sum + Number(s.venueShare), 0),
      pendingCount: settlements.filter((s) => s.status === 'PENDING').length,
    };

    return { summary, settlements };
  }
}

export const settlementService = new SettlementService();
