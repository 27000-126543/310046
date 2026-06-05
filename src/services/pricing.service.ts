import prisma from '../config/prisma';

const TICKET_TYPES = {
  EARLY_BIRD: 'EARLY_BIRD',
  STANDARD: 'STANDARD',
  LAST_MINUTE: 'LAST_MINUTE',
  VIP: 'VIP',
  GROUP: 'GROUP',
  COMBO: 'COMBO',
} as const;

export interface PricingTier {
  type: string;
  name: string;
  price: number;
  quantity: number;
  startTime?: Date;
  endTime?: Date;
  discountRate: number;
}

export interface PricingRecommendation {
  basePrice: number;
  projectedRevenue: number;
  estimatedAttendance: number;
  tiers: PricingTier[];
}

export class PricingService {
  async calculatePricingRecommendation(
    venueId: string,
    basePrice: number,
    eventDate: Date
  ): Promise<PricingRecommendation> {
    const venue = await prisma.venue.findUnique({
      where: { id: venueId },
      include: {
        zones: true,
        events: {
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            tickets: {
              where: { status: { in: ['SOLD', 'USED'] } },
            },
          },
        },
      },
    });

    if (!venue) {
      throw new Error('场馆不存在');
    }

    const historicalAttendanceRate = this.calculateHistoricalAttendanceRate(venue.events);
    const avgAttendanceRate = (venue.avgAttendanceRate + historicalAttendanceRate) / 2;
    const estimatedAttendance = Math.floor(venue.capacity * avgAttendanceRate);

    const daysUntilEvent = Math.ceil(
      (eventDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
    );

    const tiers = this.generatePricingTiers(basePrice, estimatedAttendance, daysUntilEvent, eventDate);

    const projectedRevenue = tiers.reduce((sum, tier) => sum + tier.price * tier.quantity, 0);

    return {
      basePrice,
      projectedRevenue,
      estimatedAttendance,
      tiers,
    };
  }

  private calculateHistoricalAttendanceRate(events: any[]): number {
    if (events.length === 0) return 0.8;

    const totalSold = events.reduce((sum, event) => sum + event.tickets.length, 0);
    const totalCapacity = events.reduce((sum, event) => sum + (event.venue?.capacity || 0), 0);

    return totalCapacity > 0 ? totalSold / totalCapacity : 0.8;
  }

  private generatePricingTiers(
    basePrice: number,
    estimatedAttendance: number,
    daysUntilEvent: number,
    eventDate: Date
  ): PricingTier[] {
    const tiers: PricingTier[] = [];
    const earlyBirdRatio = daysUntilEvent > 30 ? 0.35 : daysUntilEvent > 14 ? 0.25 : 0.15;
    const standardRatio = 0.5;
    const lastMinuteRatio = 1 - earlyBirdRatio - standardRatio;

    const earlyBirdEndDate = new Date(eventDate);
    earlyBirdEndDate.setDate(earlyBirdEndDate.getDate() - Math.floor(daysUntilEvent * 0.5));

    const standardEndDate = new Date(eventDate);
    standardEndDate.setDate(standardEndDate.getDate() - 1);

    tiers.push({
      type: TICKET_TYPES.EARLY_BIRD,
      name: '早鸟票',
      price: Math.round(basePrice * 0.75),
      quantity: Math.floor(estimatedAttendance * earlyBirdRatio),
      startTime: new Date(),
      endTime: earlyBirdEndDate,
      discountRate: 0.25,
    });

    tiers.push({
      type: TICKET_TYPES.STANDARD,
      name: '标准票',
      price: basePrice,
      quantity: Math.floor(estimatedAttendance * standardRatio),
      startTime: earlyBirdEndDate,
      endTime: standardEndDate,
      discountRate: 0,
    });

    tiers.push({
      type: TICKET_TYPES.LAST_MINUTE,
      name: '末班票',
      price: Math.round(basePrice * 1.15),
      quantity: Math.floor(estimatedAttendance * lastMinuteRatio),
      startTime: standardEndDate,
      endTime: eventDate,
      discountRate: -0.15,
    });

    return tiers;
  }

  async createTicketTypesForEvent(eventId: string, tiers: PricingTier[]): Promise<void> {
    for (const tier of tiers) {
      await prisma.ticketTypeConfig.create({
        data: {
          eventId,
          type: tier.type,
          name: tier.name,
          price: tier.price,
          quantity: tier.quantity,
          startTime: tier.startTime,
          endTime: tier.endTime,
        },
      });
    }
  }
}

export const pricingService = new PricingService();
