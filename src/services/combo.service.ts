import prisma from '../config/prisma';

export interface ComboEvent {
  eventId: string;
  ticketTypeId: string;
  ticketCount: number;
}

export interface TimeConflict {
  event1: { id: string; name: string; startTime: Date; endTime: Date };
  event2: { id: string; name: string; startTime: Date; endTime: Date };
  overlapMinutes: number;
}

export interface ComboResult {
  comboPackageId: string;
  totalOriginalPrice: number;
  discountAmount: number;
  finalPrice: number;
  discountPercent: number;
  events: any[];
  conflicts: TimeConflict[];
}

export class ComboService {
  private discountTiers = [
    { eventCount: 2, discount: 10 },
    { eventCount: 3, discount: 15 },
    { eventCount: 4, discount: 20 },
    { eventCount: 5, discount: 25 },
  ];

  async checkTimeConflicts(eventIds: string[]): Promise<TimeConflict[]> {
    const events = await prisma.event.findMany({
      where: { id: { in: eventIds } },
      select: { id: true, name: true, startTime: true, endTime: true },
    });

    const conflicts: TimeConflict[] = [];

    for (let i = 0; i < events.length; i++) {
      for (let j = i + 1; j < events.length; j++) {
        const overlap = this.calculateTimeOverlap(events[i], events[j]);
        if (overlap > 0) {
          conflicts.push({
            event1: events[i],
            event2: events[j],
            overlapMinutes: overlap,
          });
        }
      }
    }

    return conflicts;
  }

  private calculateTimeOverlap(event1: any, event2: any): number {
    const start1 = new Date(event1.startTime).getTime();
    const end1 = new Date(event1.endTime).getTime();
    const start2 = new Date(event2.startTime).getTime();
    const end2 = new Date(event2.endTime).getTime();

    const overlapStart = Math.max(start1, start2);
    const overlapEnd = Math.min(end1, end2);

    if (overlapStart >= overlapEnd) return 0;

    return Math.floor((overlapEnd - overlapStart) / (1000 * 60));
  }

  suggestAlternativeSlots(eventId: string, conflictingEventId: string): any[] {
    return [
      { suggestedTime: '次日同一时段', reason: '避免时间冲突' },
      { suggestedTime: '提前2小时开场', reason: '错开高峰期' },
      { suggestedTime: '延后1小时开场', reason: '预留转场时间' },
    ];
  }

  calculateComboDiscount(eventCount: number, totalAmount: number): { discountPercent: number; discountAmount: number } {
    const tier = this.discountTiers.find((t) => t.eventCount <= eventCount) || this.discountTiers[0];
    const discountPercent = tier ? tier.discount : 0;
    const discountAmount = Number((totalAmount * discountPercent / 100).toFixed(2));

    return { discountPercent, discountAmount };
  }

  async createComboPackage(
    userId: string,
    comboEvents: ComboEvent[],
    name: string
  ): Promise<ComboResult> {
    const eventIds = comboEvents.map((e) => e.eventId);
    const conflicts = await this.checkTimeConflicts(eventIds);

    if (conflicts.length > 0) {
      throw new Error(`存在时间冲突，请调整选择的活动`);
    }

    const events = await prisma.event.findMany({
      where: { id: { in: eventIds } },
      include: { ticketTypes: true },
    });

    let totalOriginalPrice = 0;
    const ticketSelections: Array<{
      eventId: string;
      ticketTypeId: string;
      price: number;
      quantity: number;
    }> = [];

    for (const comboEvent of comboEvents) {
      const ticketType = await prisma.ticketTypeConfig.findUnique({
        where: { id: comboEvent.ticketTypeId },
      });

      if (!ticketType) {
        throw new Error(`票种不存在: ${comboEvent.ticketTypeId}`);
      }

      const availableTickets = await prisma.ticket.count({
        where: {
          ticketTypeId: comboEvent.ticketTypeId,
          status: 'AVAILABLE',
        },
      });

      if (availableTickets < comboEvent.ticketCount) {
        throw new Error(`活动票券库存不足: ${ticketType.name}`);
      }

      const itemTotal = Number(ticketType.price) * comboEvent.ticketCount;
      totalOriginalPrice += itemTotal;

      ticketSelections.push({
        eventId: comboEvent.eventId,
        ticketTypeId: comboEvent.ticketTypeId,
        price: Number(ticketType.price),
        quantity: comboEvent.ticketCount,
      });
    }

    const { discountPercent, discountAmount } = this.calculateComboDiscount(
      eventIds.length,
      totalOriginalPrice
    );

    const finalPrice = totalOriginalPrice - discountAmount;

    const order = await prisma.order.create({
      data: {
        userId,
        totalAmount: finalPrice,
        status: 'PENDING',
        isCombo: true,
      },
    });

    const comboPackage = await prisma.comboPackage.create({
      data: {
        name,
        discountPercent,
        orderId: order.id,
      },
    });

    return {
      comboPackageId: comboPackage.id,
      totalOriginalPrice,
      discountAmount,
      finalPrice,
      discountPercent,
      events,
      conflicts,
    };
  }

  async getAvailableCombos(venueId?: string): Promise<any[]> {
    const where: any = { status: 'PUBLISHED' };
    if (venueId) where.venueId = venueId;

    const events = await prisma.event.findMany({
      where,
      include: {
        venue: { select: { name: true } },
        ticketTypes: true,
      },
      orderBy: { startTime: 'asc' },
      take: 20,
    });

    const combos: any[] = [];
    for (let i = 0; i < events.length; i++) {
      for (let j = i + 1; j < events.length; j++) {
        const conflicts = await this.checkTimeConflicts([events[i].id, events[j].id]);
        if (conflicts.length === 0) {
          const totalPrice = Number(events[i].basePrice) + Number(events[j].basePrice);
          const { discountPercent, discountAmount } = this.calculateComboDiscount(2, totalPrice);
          combos.push({
            events: [events[i], events[j]],
            totalOriginalPrice: totalPrice,
            discountPercent,
            discountAmount,
            finalPrice: totalPrice - discountAmount,
          });
        }
      }
    }

    return combos.slice(0, 10);
  }
}

export const comboService = new ComboService();
