#!/bin/bash

BASE_URL="http://localhost:3000/api"

echo "=========================================="
echo "        API 测试 - 分步验证"
echo "=========================================="
echo ""

GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m'

test_api() {
  local name=$1
  local status=$2
  if [ "$status" == "200" ] || [ "$status" == "201" ]; then
    echo -e "${GREEN}✓ $name - HTTP $status OK${NC}"
    return 0
  else
    echo -e "${RED}✗ $name - HTTP $status FAILED${NC}"
    return 1
  fi
}

echo "=== 1. 健康检查 ==="
HEALTH=$(curl -s -w "\n%{http_code}" "$BASE_URL/health")
HEALTH_STATUS=$(echo "$HEALTH" | tail -1)
test_api "健康检查" $HEALTH_STATUS
echo ""

echo "=== 2. 用户登录 ==="
USER1_LOGIN=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"phone":"13700137001","password":"123456"}')
USER1_STATUS=$(echo "$USER1_LOGIN" | tail -1)
USER1_TOKEN=$(echo "$USER1_LOGIN" | head -1 | python3 -c "import sys, json; d=json.load(sys.stdin); print(d['data']['token'] if d.get('success') else '')")
test_api "用户登录" $USER1_STATUS
echo ""

echo "=== 3. 管理员登录 ==="
ADMIN_LOGIN=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"phone":"13900139001","password":"123456"}')
ADMIN_STATUS=$(echo "$ADMIN_LOGIN" | tail -1)
ADMIN_TOKEN=$(echo "$ADMIN_LOGIN" | head -1 | python3 -c "import sys, json; d=json.load(sys.stdin); print(d['data']['token'] if d.get('success') else '')")
test_api "管理员登录" $ADMIN_STATUS
echo ""

echo "=== 4. 获取活动列表 ==="
EVENTS=$(curl -s -w "\n%{http_code}" "$BASE_URL/events?limit=1" \
  -H "Authorization: Bearer $USER1_TOKEN")
EVENTS_STATUS=$(echo "$EVENTS" | tail -1)
EVENT_ID=$(echo "$EVENTS" | head -1 | python3 -c "import sys, json; d=json.load(sys.stdin); print(d['data'][0]['id'] if d.get('success') and d.get('data') else '')")
test_api "获取活动列表" $EVENTS_STATUS
echo "  活动ID: $EVENT_ID"
echo ""

if [ -n "$EVENT_ID" ]; then
  echo "=== 5. 获取可用票券 ==="
  TICKETS=$(curl -s -w "\n%{http_code}" "$BASE_URL/tickets/available?eventId=$EVENT_ID" \
    -H "Authorization: Bearer $USER1_TOKEN")
  TICKETS_STATUS=$(echo "$TICKETS" | tail -1)
  TICKET_IDS=$(echo "$TICKETS" | head -1 | python3 -c "import sys, json; d=json.load(sys.stdin); 
    if d.get('success') and d.get('data'): 
      ids = [t['id'] for t in d['data'][:2]]
      print(','.join(ids))
    else: print('')")
  test_api "获取可用票券" $TICKETS_STATUS
  echo "  票券ID: $TICKET_IDS"
  echo ""

  echo "=== 6. 风控评估 ==="
  RISK=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/orders/assess-risk" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $USER1_TOKEN" \
    -d '{"ticketCount": 2}')
  RISK_STATUS=$(echo "$RISK" | tail -1)
  test_api "风控评估" $RISK_STATUS
  echo ""

  if [ -n "$TICKET_IDS" ]; then
    IFS=',' read -ra TID_ARRAY <<< "$TICKET_IDS"
    TID1=${TID_ARRAY[0]}
    TID2=${TID_ARRAY[1]}

    echo "=== 7. 创建订单（购票） ==="
    ORDER=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/orders" \
      -H "Content-Type: application/json" \
      -H "Authorization: Bearer $USER1_TOKEN" \
      -d "{\"eventId\":\"$EVENT_ID\",\"ticketIds\":[\"$TID1\",\"$TID2\"]}")
    ORDER_STATUS=$(echo "$ORDER" | tail -1)
    ORDER_ID=$(echo "$ORDER" | head -1 | python3 -c "import sys, json; d=json.load(sys.stdin); print(d['data']['order']['id'] if d.get('success') else '')")
    test_api "创建订单" $ORDER_STATUS
    echo "  订单ID: $ORDER_ID"
    echo ""

    if [ -n "$ORDER_ID" ]; then
      echo "=== 8. 确认支付 ==="
      PAYMENT=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/orders/confirm-payment" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $USER1_TOKEN" \
        -d "{\"orderId\":\"$ORDER_ID\",\"paymentMethod\":\"ALIPAY\",\"transactionId\":\"TXN$(date +%s)\"}")
      PAYMENT_STATUS=$(echo "$PAYMENT" | tail -1)
      test_api "确认支付" $PAYMENT_STATUS
      echo ""

      echo "=== 9. 获取我的票券 ==="
      MY_TICKETS=$(curl -s -w "\n%{http_code}" "$BASE_URL/tickets/my" \
        -H "Authorization: Bearer $USER1_TOKEN")
      MY_STATUS=$(echo "$MY_TICKETS" | tail -1)
      MY_TICKET_ID=$(echo "$MY_TICKETS" | head -1 | python3 -c "import sys, json; d=json.load(sys.stdin); print(d['data'][0]['id'] if d.get('success') and d.get('data') else '')")
      test_api "获取我的票券" $MY_STATUS
      echo ""

      if [ -n "$MY_TICKET_ID" ]; then
        echo "=== 10. 票券转赠 ==="
        TRANSFER=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/tickets/transfer" \
          -H "Content-Type: application/json" \
          -H "Authorization: Bearer $USER1_TOKEN" \
          -d "{\"ticketId\":\"$MY_TICKET_ID\",\"toPhone\":\"13800138001\"}")
        TRANSFER_STATUS=$(echo "$TRANSFER" | tail -1)
        test_api "票券转赠" $TRANSFER_STATUS
        echo ""
      fi
    fi
  fi

  echo "=== 11. 生成结算 ==="
  SETTLEMENT=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/admin/settlement/calculate" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d "{\"eventId\":\"$EVENT_ID\"}")
  SETTLEMENT_STATUS=$(echo "$SETTLEMENT" | tail -1)
  test_api "生成结算" $SETTLEMENT_STATUS
  echo ""
fi

echo "=== 12. 运营看板统计 ==="
DASHBOARD=$(curl -s -w "\n%{http_code}" "$BASE_URL/admin/dashboard/stats" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
DASHBOARD_STATUS=$(echo "$DASHBOARD" | tail -1)
test_api "运营看板统计" $DASHBOARD_STATUS
echo ""

echo "=== 13. 活动绩效 ==="
PERF=$(curl -s -w "\n%{http_code}" "$BASE_URL/admin/dashboard/performance?limit=5" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
PERF_STATUS=$(echo "$PERF" | tail -1)
test_api "活动绩效" $PERF_STATUS
echo ""

echo "=== 14. 导出报表 (JSON) ==="
EXPORT_JSON=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/admin/dashboard/export" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{"format":"json","startDate":"2026-01-01","endDate":"2026-12-31"}')
EXPORT_JSON_STATUS=$(echo "$EXPORT_JSON" | tail -1)
test_api "导出报表 (JSON)" $EXPORT_JSON_STATUS
echo ""

echo "=== 15. 导出报表 (CSV) ==="
EXPORT_CSV=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/admin/dashboard/export" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{"format":"csv","startDate":"2026-01-01","endDate":"2026-12-31"}')
EXPORT_CSV_STATUS=$(echo "$EXPORT_CSV" | tail -1)
test_api "导出报表 (CSV)" $EXPORT_CSV_STATUS
echo ""

echo "=========================================="
echo "           测试完成"
echo "=========================================="
echo ""
echo "核心接口测试完成！"
