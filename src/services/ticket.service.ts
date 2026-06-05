import prisma from '../config/prisma';
import QRCode from 'qrcode';
import { v4 as uuidv4 } from 'uuid';

export interface TicketQRData {
  ticketId: string;
  eventId: string;
  userId: string;
  seatInfo: string;
  entrance: string;
  timestamp: number;
}

export class TicketService {
  async generateQRCode(ticketId: string): Promise<string> {
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        event: { select: { id: true, name: true } },
        seatMap: { select: { row: true, seatNumber: true } },
        zone: { select: { name: true, nearestEntrance: true } },
      },
    });

    if (!ticket) {
      throw new Error('票券不存在');
    }

    const qrData: TicketQRData = {
      ticketId: ticket.id,
      eventId: ticket.eventId,
      userId: ticket.userId || '',
      seatInfo: `${ticket.zone?.name} ${ticket.seatMap?.row}排${ticket.seatMap?.seatNumber}座`,
      entrance: ticket.assignedEntrance || ticket.zone?.nearestEntrance || 'A入口',
      timestamp: Date.now(),
    };

    const qrCode = await QRCode.toDataURL(JSON.stringify(qrData));
    return qrCode;
  }

  async assignEntrance(ticketId: string): Promise<string> {
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        zone: { select: { nearestEntrance: true, id: true } },
        event: {
          select: {
            venue: {
              select: {
                entrances: {
                  where: { status: 'OPEN' },
                },
              },
            },
          },
        },
      },
    });

    if (!ticket) {
      throw new Error('票券不存在');
    }

    let assignedEntrance = ticket.zone?.nearestEntrance;

    const entrances = ticket.event?.venue?.entrances || [];
    const servingEntrance = entrances.find(
      (e) => e.servingZones.includes(ticket.zoneId) && e.status === 'OPEN'
    );

    if (servingEntrance) {
      assignedEntrance = servingEntrance.name;
    }

    if (assignedEntrance) {
      await prisma.ticket.update({
        where: { id: ticketId },
        data: { assignedEntrance },
      });
    }

    return assignedEntrance || 'A入口';
  }

  async generateNavigationGuide(ticketId: string): Promise<{
    entrance: string;
    zone: string;
    seat: string;
    route: string[];
  }> {
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        zone: { select: { name: true } },
        seatMap: { select: { row: true, seatNumber: true } },
        event: { select: { venue: { select: { name: true, address: true } } } },
      },
    });

    if (!ticket) {
      throw new Error('票券不存在');
    }

    const entrance = ticket.assignedEntrance || 'A入口';
    const route = this.generateRouteSteps(entrance, ticket.zone?.name || '');

    return {
      entrance,
      zone: ticket.zone?.name || '',
      seat: `${ticket.seatMap?.row || ''}排${ticket.seatMap?.seatNumber || ''}座`,
      route,
    };
  }

  private generateRouteSteps(entrance: string, zone: string): string[] {
    const steps = [
      `1. 前往场馆${entrance}`,
      '2. 出示电子票二维码进行验票',
      `3. 验票后按照指示前往${zone}`,
      '4. 根据座位号找到对应位置',
    ];
    return steps;
  }

  async lockTickets(ticketIds: string[], userId: string): Promise<void> {
    await prisma.ticket.updateMany({
      where: {
        id: { in: ticketIds },
        status: 'AVAILABLE',
      },
      data: {
        status: 'LOCKED',
        userId,
      },
    });
  }

  async unlockTickets(ticketIds: string[]): Promise<void> {
    await prisma.ticket.updateMany({
      where: {
        id: { in: ticketIds },
        status: 'LOCKED',
      },
      data: {
        status: 'AVAILABLE',
        userId: null,
      },
    });
  }

  async confirmTicketSale(ticketId: string, userId: string): Promise<void> {
    const qrCode = await this.generateQRCode(ticketId);
    const entrance = await this.assignEntrance(ticketId);

    await prisma.ticket.update({
      where: { id: ticketId },
      data: {
        status: 'SOLD',
        userId,
        qrCode,
        assignedEntrance: entrance,
      },
    });

    await prisma.seatMap.updateMany({
      where: { ticket: { id: ticketId } },
      data: { isAvailable: false },
    });
  }

  async verifyTicket(ticketId: string, scannerId: string): Promise<boolean> {
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: { event: { select: { startTime: true, endTime: true } } },
    });

    if (!ticket) {
      return false;
    }

    if (ticket.status !== 'SOLD' && ticket.status !== 'TRANSFERRED') {
      return false;
    }

    const now = new Date();
    if (now < ticket.event.startTime || now > ticket.event.endTime) {
      return false;
    }

    await prisma.ticket.update({
      where: { id: ticketId },
      data: { status: 'USED', usedAt: new Date() },
    });

    return true;
  }

  async getAvailableTickets(eventId: string, zoneId?: string): Promise<any[]> {
    const where: any = {
      eventId,
      status: 'AVAILABLE',
    };
    if (zoneId) where.zoneId = zoneId;

    const tickets = await prisma.ticket.findMany({
      where,
      include: {
        ticketType: true,
        zone: true,
        seatMap: true,
      },
      take: 50,
    });

    return tickets;
  }
}

export const ticketService = new TicketService();
