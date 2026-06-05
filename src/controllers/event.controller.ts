import { Response, NextFunction } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/auth.middleware';
import { pricingService } from '../services/pricing.service';
import { AppError } from '../middleware/error.middleware';

async function generateEventTickets(eventId: string, venueId: string): Promise<void> {
  const zones = await prisma.zone.findMany({ where: { venueId } });
  const ticketTypes = await prisma.ticketTypeConfig.findMany({ where: { eventId } });

  for (const zone of zones) {
    for (const ticketType of ticketTypes) {
      const allZones = await prisma.zone.findMany({ where: { venueId } });
      const zoneRatio = zone.capacity / allZones.reduce((sum, z) => sum + z.capacity, 0);
      const ticketsToCreate = Math.floor(ticketType.quantity * zoneRatio);

      const seatMaps = await prisma.seatMap.findMany({
        where: { zoneId: zone.id, isAvailable: true },
        take: ticketsToCreate,
      });

      for (let i = 0; i < seatMaps.length; i++) {
        await prisma.ticket.create({
          data: {
            eventId,
            ticketTypeId: ticketType.id,
            zoneId: zone.id,
            seatMapId: seatMaps[i].id,
            price: ticketType.price,
            status: 'AVAILABLE',
          },
        });
      }
    }
  }
}

export const getPricingRecommendation = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { venueId, basePrice, eventDate } = req.body;

    if (!venueId || !basePrice || !eventDate) {
      throw new AppError('缺少必要参数', 400);
    }

    const recommendation = await pricingService.calculatePricingRecommendation(
      venueId,
      Number(basePrice),
      new Date(eventDate)
    );

    res.json({
      success: true,
      data: recommendation,
    });
  } catch (error) {
    next(error);
  }
};

export const createEvent = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { name, description, venueId, startTime, endTime, basePrice, autoGenerateTickets = true } = req.body;

    if (!name || !venueId || !startTime || !endTime || !basePrice) {
      throw new AppError('缺少必要参数', 400);
    }

    const venue = await prisma.venue.findUnique({ where: { id: venueId } });
    if (!venue) {
      throw new AppError('场馆不存在', 404);
    }

    const recommendation = await pricingService.calculatePricingRecommendation(
      venueId,
      Number(basePrice),
      new Date(startTime)
    );

    const event = await prisma.event.create({
      data: {
        name,
        description,
        venueId,
        organizerId: req.user!.id,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        basePrice: Number(basePrice),
        status: 'PUBLISHED',
        recommendedPricing: JSON.stringify(recommendation),
      },
      include: {
        venue: true,
        ticketTypes: true,
      },
    });

    if (autoGenerateTickets) {
      await pricingService.createTicketTypesForEvent(event.id, recommendation.tiers);
      await generateEventTickets(event.id, venueId);
    }

    const eventWithTickets = await prisma.event.findUnique({
      where: { id: event.id },
      include: {
        venue: true,
        ticketTypes: true,
        _count: {
          select: { tickets: true },
        },
      },
    });

    res.status(201).json({
      success: true,
      data: eventWithTickets,
      message: '活动创建成功',
    });
  } catch (error) {
    next(error);
  }
};

export const getEvents = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { page = 1, limit = 10, status, venueId } = req.query;

    const where: any = {};
    if (status) where.status = status;
    if (venueId) where.venueId = venueId;

    const events = await prisma.event.findMany({
      where,
      include: {
        venue: { select: { name: true, address: true } },
        ticketTypes: true,
        _count: { select: { tickets: true, orders: true } },
      },
      skip: (Number(page) - 1) * Number(limit),
      take: Number(limit),
      orderBy: { createdAt: 'desc' },
    });

    const total = await prisma.event.count({ where });

    res.json({
      success: true,
      data: events,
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
};

export const getEventById = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        venue: {
          include: {
            zones: true,
            entrances: true,
          },
        },
        ticketTypes: true,
        organizer: { select: { name: true, email: true } },
      },
    });

    if (!event) {
      throw new AppError('活动不存在', 404);
    }

    res.json({
      success: true,
      data: event,
    });
  } catch (error) {
    next(error);
  }
};

export const updateEvent = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const data = req.body;

    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) {
      throw new AppError('活动不存在', 404);
    }

    if (event.organizerId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError('无权限修改此活动', 403);
    }

    const updated = await prisma.event.update({
      where: { id },
      data,
      include: { venue: true, ticketTypes: true },
    });

    res.json({
      success: true,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
};
