import prisma from '../config/prisma';

export interface FlowThreshold {
  warning: number;
  danger: number;
  critical: number;
}

export interface FlowAlert {
  eventId: string;
  entranceId: string;
  entranceName: string;
  currentFlow: number;
  threshold: number;
  level: 'WARNING' | 'DANGER' | 'CRITICAL';
  message: string;
  timestamp: Date;
}

export class FlowMonitoringService {
  private thresholds: FlowThreshold = {
    warning: 70,
    danger: 85,
    critical: 95,
  };

  async recordEntranceFlow(
    eventId: string,
    entranceId: string,
    peopleCount: number
  ): Promise<FlowAlert | null> {
    const entrance = await prisma.entrance.findUnique({
      where: { id: entranceId },
      include: { venue: true },
    });

    if (!entrance) {
      throw new Error('入口不存在');
    }

    const currentFlow = entrance.currentFlow + peopleCount;
    const flowPercent = (currentFlow / entrance.maxFlowRate) * 100;

    await prisma.entrance.update({
      where: { id: entranceId },
      data: { currentFlow },
    });

    await prisma.flowRecord.create({
      data: {
        eventId,
        entranceId,
        entranceName: entrance.name,
        peopleCount: currentFlow,
        recordedAt: new Date(),
      },
    });

    let alert: FlowAlert | null = null;

    if (flowPercent >= this.thresholds.critical) {
      alert = await this.handleCriticalFlow(eventId, entranceId, entrance.name, currentFlow, entrance.maxFlowRate);
    } else if (flowPercent >= this.thresholds.danger) {
      alert = await this.handleDangerFlow(eventId, entranceId, entrance.name, currentFlow, entrance.maxFlowRate);
    } else if (flowPercent >= this.thresholds.warning) {
      alert = {
        eventId,
        entranceId,
        entranceName: entrance.name,
        currentFlow,
        threshold: this.thresholds.warning,
        level: 'WARNING',
        message: `${entrance.name}人流达到预警值`,
        timestamp: new Date(),
      };
    }

    return alert;
  }

  private async handleCriticalFlow(
    eventId: string,
    entranceId: string,
    entranceName: string,
    currentFlow: number,
    maxFlowRate: number
  ): Promise<FlowAlert> {
    await prisma.entrance.update({
      where: { id: entranceId },
      data: { status: 'RESTRICTED' },
    });

    await this.activateBackupEntrances(eventId);

    await prisma.flowRecord.updateMany({
      where: { eventId, entranceId, isLimited: false },
      data: { isLimited: true, limitedAt: new Date() },
    });

    return {
      eventId,
      entranceId,
      entranceName,
      currentFlow,
      threshold: this.thresholds.critical,
      level: 'CRITICAL',
      message: `${entranceName}已启动限流，已开启备用通道`,
      timestamp: new Date(),
    };
  }

  private async handleDangerFlow(
    eventId: string,
    entranceId: string,
    entranceName: string,
    currentFlow: number,
    maxFlowRate: number
  ): Promise<FlowAlert> {
    return {
      eventId,
      entranceId,
      entranceName,
      currentFlow,
      threshold: this.thresholds.danger,
      level: 'DANGER',
      message: `${entranceName}人流接近饱和，请注意监控`,
      timestamp: new Date(),
    };
  }

  private async activateBackupEntrances(eventId: string): Promise<void> {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: {
        venue: {
          include: {
            entrances: {
              where: { isBackup: true, status: 'STANDBY' },
            },
          },
        },
      },
    });

    if (!event?.venue?.entrances) return;

    for (const entrance of event.venue.entrances) {
      await prisma.entrance.update({
        where: { id: entrance.id },
        data: { status: 'OPEN' },
      });
    }
  }

  async resetEntranceFlow(entranceId: string): Promise<void> {
    await prisma.entrance.update({
      where: { id: entranceId },
      data: { currentFlow: 0, status: 'OPEN' },
    });
  }

  async getEventFlowStatus(eventId: string): Promise<any> {
    const records = await prisma.flowRecord.findMany({
      where: { eventId },
      orderBy: { recordedAt: 'desc' },
      take: 50,
    });

    const entrances = await prisma.entrance.findMany({
      where: { venue: { events: { some: { id: eventId } } } },
    });

    const summary = {
      totalPeople: records.reduce((sum, r) => sum + r.peopleCount, 0),
      limitedCount: records.filter((r) => r.isLimited).length,
      currentEntranceStatus: entrances.map((e) => ({
        id: e.id,
        name: e.name,
        status: e.status,
        currentFlow: e.currentFlow,
        maxFlowRate: e.maxFlowRate,
        loadPercent: (e.currentFlow / e.maxFlowRate) * 100,
      })),
    };

    return { summary, records };
  }

  async liftRestriction(entranceId: string): Promise<void> {
    const entrance = await prisma.entrance.findUnique({
      where: { id: entranceId },
    });

    if (!entrance) return;

    const loadPercent = (entrance.currentFlow / entrance.maxFlowRate) * 100;

    if (loadPercent < this.thresholds.warning) {
      await prisma.entrance.update({
        where: { id: entranceId },
        data: { status: 'OPEN' },
      });

      await prisma.flowRecord.updateMany({
        where: { entranceId, isLimited: true, resumedAt: null },
        data: { resumedAt: new Date() },
      });
    }
  }
}

export const flowMonitoringService = new FlowMonitoringService();
