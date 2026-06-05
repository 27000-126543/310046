import prisma from './src/config/prisma';

async function initTestData() {
  console.log('开始初始化测试数据...');

  // 1. 获取或创建场馆
  let venue = await prisma.venue.findFirst();
  if (!venue) {
    venue = await prisma.venue.create({
      data: {
        name: '国家体育馆',
        address: '北京市朝阳区',
        capacity: 5000,
        zoneCount: 3,
        avgAttendanceRate: 0.85,
      },
    });
    console.log('创建场馆:', venue.name);
  } else {
    console.log('使用已有场馆:', venue.name);
  }

  // 2. 获取或创建区域
  let zones = await prisma.zone.findMany({ where: { venueId: venue.id } });
  if (zones.length === 0) {
    zones = await Promise.all([
      prisma.zone.create({
        data: {
          venueId: venue.id,
          name: 'A区',
          capacity: 2000,
          basePrice: 280,
          nearestEntrance: 'A入口',
        },
      }),
    ]);
    console.log('创建区域:', zones.length);
  } else {
    console.log('使用已有区域:', zones.length);
  }

  // 3. 获取或创建入口
  let entrances = await prisma.entrance.findMany({ where: { venueId: venue.id } });
  if (entrances.length === 0) {
    entrances = await Promise.all([
      prisma.entrance.create({
        data: {
          venueId: venue.id,
          name: 'A入口',
          maxFlowRate: 500,
          servingZones: 'A区',
        },
      }),
    ]);
    console.log('创建入口:', entrances.length);
  } else {
    console.log('使用已有入口:', entrances.length);
  }

  // 4. 获取组织者用户
  const organizer = await prisma.user.findFirst({ where: { role: 'ORGANIZER' } });
  if (!organizer) {
    console.log('未找到组织者用户');
    return;
  }

  // 5. 创建活动
  const event = await prisma.event.create({
    data: {
      name: '2026测试演唱会',
      description: '测试用演唱会',
      venueId: venue.id,
      organizerId: organizer.id,
      startTime: new Date('2026-09-15T19:30:00'),
      endTime: new Date('2026-09-15T22:00:00'),
      basePrice: 280,
      status: 'PUBLISHED',
    },
  });
  console.log('活动创建成功:', event.name);

  // 6. 创建票种配置
  const ticketTypes = await Promise.all([
    prisma.ticketTypeConfig.create({
      data: {
        eventId: event.id,
        type: 'EARLY_BIRD',
        name: '早鸟票',
        price: 210,
        quantity: 100,
        startTime: new Date(),
        endTime: new Date('2026-08-15'),
      },
    }),
    prisma.ticketTypeConfig.create({
      data: {
        eventId: event.id,
        type: 'STANDARD',
        name: '标准票',
        price: 280,
        quantity: 200,
        startTime: new Date('2026-08-15'),
        endTime: new Date('2026-09-14'),
      },
    }),
  ]);
  console.log('票种创建成功:', ticketTypes.length);

  // 7. 创建座位和票务
  const zone = zones[0];
  const tickets: any[] = [];

  for (let i = 1; i <= 10; i++) {
    const seatMap = await prisma.seatMap.create({
      data: {
        zoneId: zone.id,
        row: 'A',
        seatNumber: String(i),
        isAvailable: true,
      },
    });

    const ticket = await prisma.ticket.create({
      data: {
        eventId: event.id,
        ticketTypeId: ticketTypes[0].id,
        zoneId: zone.id,
        seatMapId: seatMap.id,
        price: ticketTypes[0].price,
        status: 'AVAILABLE',
      },
    });
    tickets.push(ticket);
  }
  console.log('票务创建成功:', tickets.length);

  console.log('');
  console.log('=== 测试数据 ===');
  console.log('Event ID:', event.id);
  console.log('Zone ID:', zone.id);
  console.log('Ticket Type ID:', ticketTypes[0].id);
  console.log('Ticket IDs:', tickets.map(t => t.id).join(', '));
  console.log('');
  console.log('初始化完成！');

  process.exit(0);
}

initTestData().catch(console.error);
