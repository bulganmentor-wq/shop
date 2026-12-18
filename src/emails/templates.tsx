import { Column, Heading, Link, Row, Section, Text } from "@react-email/components";
import type { ShippingAddress } from "@/db/schema";
import { DELIVERY, orderNumber, REFUND_DAYS, type DeliveryMethod } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { button, C, EmailLayout, heading, small, text } from "./layout";

/** What the templates need about an order. Deliberately no eBarimt lottery / QR data. */
export type EmailOrder = {
  id: number;
  items: { name: string; options: { color?: string | null; size?: string | null }; qty: number; unitPriceMnt: number }[];
  subtotalMnt: number;
  shippingMnt: number;
  taxMnt: number;
  totalMnt: number;
  refundedMnt: number;
  deliveryMethod: DeliveryMethod;
  shippingAddress: ShippingAddress;
  carrier: string | null;
  trackingNumber: string | null;
};

type Base = { appUrl: string; order: EmailOrder };

const orderUrl = (appUrl: string, id: number) => `${appUrl}/account/orders/${id}`;

function Items({ order }: { order: EmailOrder }) {
  return (
    <Section style={{ border: `1px solid ${C.line}`, borderRadius: "6px", padding: "12px 16px", margin: "8px 0 16px" }}>
      {order.items.map((it, i) => {
        const opts = [it.options.color, it.options.size].filter(Boolean).join(" · ");
        return (
          <Row key={i} style={{ padding: "6px 0" }}>
            <Column>
              <Text style={{ ...text, margin: 0 }}>
                {it.name} × {it.qty}
              </Text>
              {opts ? <Text style={small}>{opts}</Text> : null}
            </Column>
            <Column align="right" style={{ verticalAlign: "top" }}>
              <Text style={{ ...text, margin: 0 }}>{formatMnt(it.unitPriceMnt * it.qty)}</Text>
            </Column>
          </Row>
        );
      })}
      <Row style={{ borderTop: `1px solid ${C.line}`, paddingTop: "8px", marginTop: "6px" }}>
        <Column>
          <Text style={small}>Барааны дүн</Text>
          <Text style={small}>{DELIVERY[order.deliveryMethod].label}</Text>
          <Text style={{ ...text, fontWeight: 600, margin: "4px 0 0" }}>Нийт</Text>
          <Text style={small}>НӨАТ (үнэд багтсан)</Text>
        </Column>
        <Column align="right">
          <Text style={small}>{formatMnt(order.subtotalMnt)}</Text>
          <Text style={small}>{order.shippingMnt === 0 ? "Үнэгүй" : formatMnt(order.shippingMnt)}</Text>
          <Text style={{ ...text, fontWeight: 600, margin: "4px 0 0" }}>{formatMnt(order.totalMnt)}</Text>
          <Text style={small}>{formatMnt(order.taxMnt)}</Text>
        </Column>
      </Row>
    </Section>
  );
}

function Address({ a }: { a: ShippingAddress }) {
  return (
    <Text style={{ ...text, color: C.muted }}>
      {a.name}, {a.phone}
      <br />
      {a.district}, {a.khoroo}, {a.detail}
    </Text>
  );
}

function OrderButton({ appUrl, id, label = "Захиалга харах" }: { appUrl: string; id: number; label?: string }) {
  return (
    <Section style={{ margin: "8px 0 4px" }}>
      <Link href={orderUrl(appUrl, id)} style={button}>
        {label}
      </Link>
    </Section>
  );
}

export function OrderConfirmationEmail({ appUrl, order }: Base) {
  const no = orderNumber(order.id);
  return (
    <EmailLayout appUrl={appUrl} preview={`${no} захиалгын төлбөр баталгаажлаа`}>
      <Heading style={heading}>Баярлалаа! Төлбөр баталгаажлаа.</Heading>
      <Text style={text}>
        Таны <strong>{no}</strong> захиалгын төлбөрийг QPay-ээр хүлээн авлаа. Бид бэлтгэж эхэллээ. Хүргэлтийн хугацаа: {DELIVERY[order.deliveryMethod].eta}.
      </Text>
      <Items order={order} />
      <Text style={{ ...small, marginBottom: "4px" }}>Хүргэх хаяг</Text>
      <Address a={order.shippingAddress} />
      <Text style={text}>eBarimt баримтаа захиалгын хуудаснаас харна уу.</Text>
      <OrderButton appUrl={appUrl} id={order.id} />
    </EmailLayout>
  );
}

export function OrderShippedEmail({ appUrl, order }: Base) {
  const no = orderNumber(order.id);
  return (
    <EmailLayout appUrl={appUrl} preview={`${no} захиалга хүргэлтэнд гарлаа`}>
      <Heading style={heading}>Захиалга тань замдаа гарлаа</Heading>
      <Text style={text}>
        <strong>{no}</strong> захиалгыг хүргэлтэнд гаргалаа.
      </Text>
      {order.carrier || order.trackingNumber ? (
        <Section style={{ backgroundColor: C.paper, borderRadius: "6px", padding: "12px 16px", margin: "0 0 16px" }}>
          {order.carrier ? <Text style={{ ...text, margin: 0 }}>Хүргэгч: {order.carrier}</Text> : null}
          {order.trackingNumber ? <Text style={{ ...text, margin: 0 }}>Хянах дугаар: {order.trackingNumber}</Text> : null}
        </Section>
      ) : null}
      <Text style={{ ...small, marginBottom: "4px" }}>Хүргэх хаяг</Text>
      <Address a={order.shippingAddress} />
      <OrderButton appUrl={appUrl} id={order.id} label="Явцыг харах" />
    </EmailLayout>
  );
}

export function OrderDeliveredEmail({ appUrl, order }: Base) {
  const no = orderNumber(order.id);
  return (
    <EmailLayout appUrl={appUrl} preview={`${no} захиалга хүргэгдлээ`}>
      <Heading style={heading}>Захиалга хүргэгдлээ</Heading>
      <Text style={text}>
        <strong>{no}</strong> захиалгыг хүлээлгэн өглөө. Таалагдсан гэдэгт итгэж байна.
      </Text>
      <Text style={text}>
        Бараагаа {REFUND_DAYS} хоногийн дотор буцаах боломжтой. Сэтгэгдлээ үлдээвэл бусад худалдан авагчдад тустай.
      </Text>
      <OrderButton appUrl={appUrl} id={order.id} label="Сэтгэгдэл бичих" />
    </EmailLayout>
  );
}

export function OrderRefundedEmail({ appUrl, order, refundMnt }: Base & { refundMnt: number | null }) {
  const no = orderNumber(order.id);
  const full = order.refundedMnt >= order.totalMnt;
  return (
    <EmailLayout appUrl={appUrl} preview={`${no} захиалгын буцаалт бүртгэгдлээ`}>
      <Heading style={heading}>Буцаалт бүртгэгдлээ</Heading>
      <Text style={text}>
        <strong>{no}</strong> захиалгын {refundMnt ? <strong>{formatMnt(refundMnt)}</strong> : "мөнгө"}-ийг таны дансанд буцаан шилжүүллээ
        {full ? "." : ` (нийт ${formatMnt(order.refundedMnt)} / ${formatMnt(order.totalMnt)}).`}
      </Text>
      <Text style={text}>Банкнаас хамааран дансанд орох хүртэл 1–3 ажлын өдөр болж болно.</Text>
      <OrderButton appUrl={appUrl} id={order.id} />
    </EmailLayout>
  );
}

export function LatePaymentRefundEmail({ appUrl, order }: Base) {
  const no = orderNumber(order.id);
  return (
    <EmailLayout appUrl={appUrl} preview={`${no}: төлбөр хоцорч ирсэн тул буцаана`}>
      <Heading style={heading}>Төлбөрийг тань буцаана</Heading>
      <Text style={text}>
        <strong>{no}</strong> захиалгын төлбөр хугацаа дууссаны дараа ирсэн бөгөөд тэр хооронд бараа дууссан байна. Уучлаарай.
      </Text>
      <Text style={text}>
        Төлсөн {formatMnt(order.totalMnt)}-ийг бүтнээр нь буцаана. Бид тантай удахгүй холбогдож, буцаан шилжүүлэх дансаа баталгаажуулна.
      </Text>
      <OrderButton appUrl={appUrl} id={order.id} />
    </EmailLayout>
  );
}

const ALERT_TEXT: Record<string, string> = {
  late_payment_needs_refund: "Хожуу төлбөр ирсэн ч нөөц хүрэлцэхгүй — гараар буцаалт хийх шаардлагатай.",
  amount_mismatch: "Нэхэмжлэхийн дүн захиалгатай таарахгүй байна.",
  low_stock: "Барааны нөөц багасч байна.",
};

export function AdminAlertEmail({ appUrl, kind, orderId, detail }: { appUrl: string; kind: string; orderId: number | null; detail?: string }) {
  const what = ALERT_TEXT[kind] ?? "Анхаарах шаардлагатай үйл явдал гарлаа.";
  return (
    <EmailLayout appUrl={appUrl} preview={`[Админ] ${kind}`}>
      <Heading style={heading}>Админы анхааруулга</Heading>
      <Text style={text}>
        <strong>{kind}</strong>
      </Text>
      <Text style={text}>{what}</Text>
      {detail ? <Text style={{ ...text, color: C.muted }}>{detail}</Text> : null}
      <Section style={{ margin: "8px 0 4px" }}>
        <Link href={orderId ? `${appUrl}/admin/orders/${orderId}` : `${appUrl}/admin`} style={button}>
          {orderId ? `${orderNumber(orderId)} нээх` : "Самбар нээх"}
        </Link>
      </Section>
    </EmailLayout>
  );
}
