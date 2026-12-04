// Fake react-native-razorpay: records the options, pays (or cancels) as the test says.
const w = window as any;
export default { async open(o: Record<string, unknown>) { w.__rzp = o; if (w.__rzpCancel) throw { code: 0, description: "Payment cancelled by user" }; return { razorpay_payment_id: "pay_1", razorpay_order_id: String(o.order_id ?? ""), razorpay_signature: "sig" }; } };
