import { Request, Response, NextFunction } from 'express';
import prisma from '../config/prisma';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AppError } from '../middleware/error.middleware';

function generateToken(id: string, role: string, phone: string): string {
  return jwt.sign(
    { id, role, phone },
    process.env.JWT_SECRET || 'secret',
    { expiresIn: (process.env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn']) || '7d' }
  );
}

export const register = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, password, name, email, role = 'USER' } = req.body;

    if (!phone || !password) {
      throw new AppError('手机号和密码不能为空', 400);
    }

    const existingUser = await prisma.user.findUnique({ where: { phone } });
    if (existingUser) {
      throw new AppError('该手机号已注册', 400);
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        phone,
        passwordHash,
        name,
        email,
        role,
      },
      select: {
        id: true,
        phone: true,
        name: true,
        email: true,
        role: true,
        isVerified: true,
        createdAt: true,
      },
    });

    const token = generateToken(user.id, user.role, user.phone);

    res.status(201).json({
      success: true,
      data: {
        user,
        token,
      },
      message: '注册成功',
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, password } = req.body;

    if (!phone || !password) {
      throw new AppError('手机号和密码不能为空', 400);
    }

    const user = await prisma.user.findUnique({ where: { phone } });
    if (!user) {
      throw new AppError('手机号或密码错误', 401);
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      throw new AppError('手机号或密码错误', 401);
    }

    const token = generateToken(user.id, user.role, user.phone);

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          phone: user.phone,
          name: user.name,
          email: user.email,
          role: user.role,
          isVerified: user.isVerified,
          riskLevel: user.riskLevel,
        },
        token,
      },
      message: '登录成功',
    });
  } catch (error) {
    next(error);
  }
};

export const verifyIdentity = async (req: any, res: Response, next: NextFunction) => {
  try {
    const { idCard, realName } = req.body;

    if (!idCard || !realName) {
      throw new AppError('身份证号和真实姓名不能为空', 400);
    }

    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        idCard,
        name: realName,
        isVerified: true,
      },
      select: {
        id: true,
        phone: true,
        name: true,
        isVerified: true,
      },
    });

    res.json({
      success: true,
      data: user,
      message: '实名认证成功',
    });
  } catch (error) {
    next(error);
  }
};

export const getProfile = async (req: any, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        phone: true,
        name: true,
        email: true,
        role: true,
        isVerified: true,
        riskLevel: true,
        totalPurchases: true,
        refundCount: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new AppError('用户不存在', 404);
    }

    res.json({
      success: true,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};
