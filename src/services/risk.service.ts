import prisma from '../config/prisma';

const RiskLevel = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  EXTREME: 'EXTREME',
} as const;

type RiskLevelType = typeof RiskLevel[keyof typeof RiskLevel];

export interface RiskAssessment {
  userId: string;
  riskLevel: string;
  score: number;
  maxTicketsPerPurchase: number;
  requiresVerification: boolean;
  reasons: string[];
}

export class RiskService {
  async assessUserRisk(userId: string, ticketCount: number): Promise<RiskAssessment> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        orders: {
          take: 20,
          orderBy: { createdAt: 'desc' },
        },
        tickets: true,
      },
    });

    if (!user) {
      throw new Error('用户不存在');
    }

    const reasons: string[] = [];
    let score = 0;

    const purchaseFrequency = this.calculatePurchaseFrequency(user.orders);
    if (purchaseFrequency > 5) {
      score += 30;
      reasons.push('购票频率异常高');
    } else if (purchaseFrequency > 2) {
      score += 10;
    }

    const refundRate = user.totalPurchases > 0 ? user.refundCount / user.totalPurchases : 0;
    if (refundRate > 0.3) {
      score += 30;
      reasons.push('退票率过高');
    } else if (refundRate > 0.1) {
      score += 15;
    }

    if (!user.isVerified) {
      score += 20;
      reasons.push('未完成实名认证');
    }

    const recentPurchases = user.orders.filter(
      (o) => o.createdAt > new Date(Date.now() - 24 * 60 * 60 * 1000)
    ).length;
    if (recentPurchases > 3) {
      score += 25;
      reasons.push('24小时内购票次数过多');
    }

    if (ticketCount > 4) {
      score += 15;
      reasons.push('单次购票数量较多');
    }

    const riskLevel = this.calculateRiskLevel(score);
    const maxTickets = this.getMaxTicketsByRisk(riskLevel);
    const requiresVerification = riskLevel === RiskLevel.HIGH || riskLevel === RiskLevel.EXTREME;

    return {
      userId,
      riskLevel,
      score,
      maxTicketsPerPurchase: Math.min(maxTickets, ticketCount > maxTickets ? maxTickets : ticketCount),
      requiresVerification,
      reasons,
    };
  }

  private calculatePurchaseFrequency(orders: any[]): number {
    if (orders.length < 2) return 0;

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const recentOrders = orders.filter((o) => o.createdAt > thirtyDaysAgo);

    return recentOrders.length;
  }

  private calculateRiskLevel(score: number): RiskLevelType {
    if (score >= 80) return RiskLevel.EXTREME;
    if (score >= 50) return RiskLevel.HIGH;
    if (score >= 25) return RiskLevel.MEDIUM;
    return RiskLevel.LOW;
  }

  private getMaxTicketsByRisk(riskLevel: RiskLevelType): number {
    switch (riskLevel) {
      case RiskLevel.EXTREME:
        return 1;
      case RiskLevel.HIGH:
        return 2;
      case RiskLevel.MEDIUM:
        return 4;
      case RiskLevel.LOW:
        return 10;
      default:
        return 2;
    }
  }

  async updateUserRiskLevel(userId: string): Promise<void> {
    const assessment = await this.assessUserRisk(userId, 1);
    await prisma.user.update({
      where: { id: userId },
      data: { riskLevel: assessment.riskLevel },
    });
  }
}

export const riskService = new RiskService();
