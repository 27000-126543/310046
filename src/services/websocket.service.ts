import { WebSocketServer, WebSocket } from 'ws';
import { createServer, Server } from 'http';
import express from 'express';

export interface WSMessage {
  type: string;
  data: any;
  timestamp: Date;
}

export interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  roles: string[];
  subscribedEvents: string[];
}

export class WebSocketService {
  private wss!: WebSocketServer;
  private clients: Map<string, ConnectedClient> = new Map();

  init(server: Server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws: WebSocket) => {
      const clientId = this.generateClientId();

      ws.on('message', (message: string) => {
        try {
          const parsed = JSON.parse(message);
          this.handleMessage(clientId, ws, parsed);
        } catch (error) {
          ws.send(JSON.stringify({ type: 'error', message: '无效的消息格式' }));
        }
      });

      ws.on('close', () => {
        this.clients.delete(clientId);
        console.log(`客户端断开连接: ${clientId}`);
      });

      ws.send(
        JSON.stringify({
          type: 'connected',
          data: { clientId, message: 'WebSocket连接已建立' },
          timestamp: new Date(),
        })
      );
    });

    console.log('WebSocket服务已启动');
  }

  private generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private handleMessage(clientId: string, ws: WebSocket, message: any) {
    switch (message.type) {
      case 'authenticate':
        this.authenticateClient(clientId, ws, message.data);
        break;
      case 'subscribe':
        this.subscribeToEvent(clientId, message.eventId);
        break;
      case 'unsubscribe':
        this.unsubscribeFromEvent(clientId, message.eventId);
        break;
      default:
        ws.send(JSON.stringify({ type: 'error', message: '未知的消息类型' }));
    }
  }

  private authenticateClient(clientId: string, ws: WebSocket, data: any) {
    const { userId, roles = ['USER'] } = data;

    this.clients.set(clientId, {
      ws,
      userId,
      roles,
      subscribedEvents: [],
    });

    ws.send(
      JSON.stringify({
        type: 'authenticated',
        data: { message: '认证成功' },
        timestamp: new Date(),
      })
    );
  }

  private subscribeToEvent(clientId: string, eventId: string) {
    const client = this.clients.get(clientId);
    if (client && !client.subscribedEvents.includes(eventId)) {
      client.subscribedEvents.push(eventId);
      client.ws.send(
        JSON.stringify({
          type: 'subscribed',
          data: { eventId, message: `已订阅活动 ${eventId}` },
          timestamp: new Date(),
        })
      );
    }
  }

  private unsubscribeFromEvent(clientId: string, eventId: string) {
    const client = this.clients.get(clientId);
    if (client) {
      client.subscribedEvents = client.subscribedEvents.filter((e) => e !== eventId);
      client.ws.send(
        JSON.stringify({
          type: 'unsubscribed',
          data: { eventId, message: `已取消订阅活动 ${eventId}` },
          timestamp: new Date(),
        })
      );
    }
  }

  broadcastToEvent(eventId: string, messageType: string, data: any) {
    const message: WSMessage = {
      type: messageType,
      data,
      timestamp: new Date(),
    };

    const messageStr = JSON.stringify(message);

    for (const [clientId, client] of this.clients) {
      if (client.subscribedEvents.includes(eventId)) {
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.send(messageStr);
        }
      }
    }
  }

  broadcastToUser(userId: string, messageType: string, data: any) {
    const message: WSMessage = {
      type: messageType,
      data,
      timestamp: new Date(),
    };

    const messageStr = JSON.stringify(message);

    for (const [clientId, client] of this.clients) {
      if (client.userId === userId && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(messageStr);
      }
    }
  }

  broadcastToRoles(roles: string[], messageType: string, data: any) {
    const message: WSMessage = {
      type: messageType,
      data,
      timestamp: new Date(),
    };

    const messageStr = JSON.stringify(message);

    for (const [clientId, client] of this.clients) {
      if (client.roles.some((r) => roles.includes(r)) && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(messageStr);
      }
    }
  }

  notifyTicketStatusChange(ticket: any, eventId: string) {
    const notificationData = {
      ticketId: ticket.id,
      status: ticket.status,
      eventName: ticket.event?.name,
      seatInfo: ticket.seatMap
        ? `${ticket.zone?.name} ${ticket.seatMap.row}排${ticket.seatMap.seatNumber}座`
        : null,
    };

    if (ticket.userId) {
      this.broadcastToUser(ticket.userId, 'ticket_status_changed', notificationData);
    }

    this.broadcastToEvent(eventId, 'ticket_status_changed', notificationData);
    this.broadcastToRoles(['ADMIN', 'STAFF', 'ORGANIZER'], 'ticket_status_changed', notificationData);
  }

  notifyOrderStatusChange(order: any) {
    const notificationData = {
      orderId: order.id,
      status: order.status,
      totalAmount: order.totalAmount,
      ticketCount: order.items?.length || 0,
    };

    this.broadcastToUser(order.userId, 'order_status_changed', notificationData);
    this.broadcastToRoles(['ADMIN', 'STAFF', 'ORGANIZER'], 'order_status_changed', notificationData);
  }

  notifyFlowAlert(alert: any) {
    this.broadcastToEvent(alert.eventId, 'flow_alert', alert);
    this.broadcastToRoles(['ADMIN', 'STAFF', 'VENUE_OWNER'], 'flow_alert', alert);
  }
}

export const webSocketService = new WebSocketService();
