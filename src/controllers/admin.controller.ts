import { Response } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/auth.middleware';
import { flowMonitoringService } from '../services/flowMonitoring.service';
import { settlementService } from '../services/settlement.service';
import { dashboardService } from '../services/dashboard.service';
import { AppError } from '../middleware/error.middleware';

export class AdminController {
  async createVenue(req: AuthRequest, res: Response) {
    const { name, address, capacity, zoneCount, avgAttendanceRate, venueOwnerId } = req.body;

    if (!name || !address || !capacity || !zoneCount) {
      throw new AppError('缺少必要参数', 400);
    }

    const venue = await prisma.venue.create({
      data: {
        name,
        address,
        capacity: Number(capacity),
        zoneCount: Number(zoneCount),
        avgAttendanceRate: avgAttendanceRate ? Number(avgAttendanceRate) : 0.85,
        venueOwnerId,
      },
    });

    res.status(201).json({
      success: true,
      data: venue,
      message: '场馆创建成功',
    });
  }

  async createZone(req: AuthRequest, res: Response) {
    const { venueId, name, capacity, basePrice, nearestEntrance } = req.body;

    if (!venueId || !name || !capacity || !basePrice || !nearestEntrance) {
      throw new AppError('缺少必要参数', 400);
    }

    const zone = await prisma.zone.create({
      data: {
        venueId,
        name,
        capacity: Number(capacity),
        basePrice: Number(basePrice),
        nearestEntrance,
      },
    });

    res.status(201).json({
      success: true,
      data: zone,
      message: '区域创建成功',
    });
  }

  async createEntrance(req: AuthRequest, res: Response) {
    const { venueId, name, maxFlowRate, isBackup, servingZones } = req.body;

    if (!venueId || !name) {
      throw new AppError('缺少必要参数', 400);
    }

    const entrance = await prisma.entrance.create({
      data: {
        venueId,
        name,
        maxFlowRate: maxFlowRate ? Number(maxFlowRate) : 100,
        isBackup: isBackup || false,
        servingZones: servingZones || [],
        status: isBackup ? 'STANDBY' : 'OPEN',
      },
    });

    res.status(201).json({
      success: true,
      data: entrance,
      message: '入口创建成功',
    });
  }

  async createSeats(req: AuthRequest, res: Response) {
    const { zoneId, rows, seatsPerRow } = req.body;

    if (!zoneId || !rows || !seatsPerRow) {
      throw new AppError('缺少必要参数', 400);
    }

    const seatMaps: any[] = [];
    for (let r = 1; r <= rows; r++) {
      for (let s = 1; s <= seatsPerRow; s++) {
        seatMaps.push({
          zoneId,
          row: String.fromCharCode(64 + r),
          seatNumber: String(s),
          isAvailable: true,
        });
      }
    }

    for (const seat of seatMaps) {
      await prisma.seatMap.create({ data: seat });
    }

    res.json({
      success: true,
      message: `成功创建 ${rows * seatsPerRow} 个座位`,
      count: rows * seatsPerRow,
    });
  }

  async recordFlow(req: AuthRequest, res: Response) {
    const { eventId, entranceId, peopleCount } = req.body;

    const alert = await flowMonitoringService.recordEntranceFlow(
      eventId,
      entranceId,
      Number(peopleCount)
    );

    res.json({
      success: true,
      data: { alert },
      message: alert ? '人流量已记录，触发预警' : '人流量已记录',
    });
  }

  async getFlowStatus(req: AuthRequest, res: Response) {
    const { eventId } = req.params;

    const status = await flowMonitoringService.getEventFlowStatus(eventId);

    res.json({
      success: true,
      data: status,
    });
  }

  async liftEntranceRestriction(req: AuthRequest, res: Response) {
    const { entranceId } = req.params;

    await flowMonitoringService.liftRestriction(entranceId);

    res.json({
      success: true,
      message: '入口限制已解除',
    });
  }

  async calculateSettlement(req: AuthRequest, res: Response) {
    const { eventId } = req.body;

    const result = await settlementService.calculateSettlement(eventId);

    res.json({
      success: true,
      data: result,
      message: '结算已生成',
    });
  }

  async confirmSettlement(req: AuthRequest, res: Response) {
    const { settlementId } = req.params;

    await settlementService.confirmSettlement(settlementId);

    res.json({
      success: true,
      message: '结算已确认',
    });
  }

  async getSettlement(req: AuthRequest, res: Response) {
    const { eventId } = req.params;

    const settlements = await settlementService.getSettlementByEvent(eventId);

    res.json({
      success: true,
      data: settlements,
    });
  }

  async getVenueSettlements(req: AuthRequest, res: Response) {
    const { venueId } = req.params;

    const result = await settlementService.getVenueSettlements(venueId);

    res.json({
      success: true,
      data: result,
    });
  }

  async getDashboardStats(req: AuthRequest, res: Response) {
    const { venueId } = req.query;

    const stats = await dashboardService.getOverallStats(
      venueId as string | undefined
    );

    res.json({
      success: true,
      data: stats,
    });
  }

  async getEventPerformance(req: AuthRequest, res: Response) {
    const { venueId } = req.query;

    const performance = await dashboardService.getEventPerformance(
      venueId as string | undefined
    );

    res.json({
      success: true,
      data: performance,
    });
  }

  async exportReport(req: AuthRequest, res: Response) {
    const { startDate, endDate, venueId, eventId, format = 'json' } = req.body;

    const params: any = { format };
    if (startDate) params.startDate = new Date(startDate);
    if (endDate) params.endDate = new Date(endDate);
    if (venueId) params.venueId = venueId;
    if (eventId) params.eventId = eventId;

    const report = await dashboardService.exportReport(params);

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=report.csv');
      res.send(report);
    } else {
      res.json({
        success: true,
        data: report,
      });
    }
  }

  async getRealTimeUpdates(req: AuthRequest, res: Response) {
    const { eventId } = req.params;

    const updates = await dashboardService.getRealTimeUpdates(eventId);

    res.json({
      success: true,
      data: updates,
    });
  }

  async getVenues(req: AuthRequest, res: Response) {
    const venues = await prisma.venue.findMany({
      include: {
        _count: { select: { events: true, zones: true } },
      },
    });

    res.json({
      success: true,
      data: venues,
    });
  }

  async getVenueDetail(req: AuthRequest, res: Response) {
    const { id } = req.params;

    const venue = await prisma.venue.findUnique({
      where: { id },
      include: {
        zones: true,
        entrances: true,
        events: { take: 10, orderBy: { startTime: 'desc' } },
      },
    });

    if (!venue) {
      throw new AppError('场馆不存在', 404);
    }

    res.json({
      success: true,
      data: venue,
    });
  }
}

export const adminController = new AdminController();
