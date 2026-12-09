type Props = {
  message: string;
  overlay?: boolean;
};

export default function InvoiceLoadingScreen({ message, overlay = false }: Props) {
  return (
    <div className={`invoice-loading-screen ${overlay ? "invoice-loading-overlay" : ""}`} role="status" aria-live="polite" aria-busy="true">
      <div className="invoice-loading-content">
        <div className="invoice-loading-art" aria-hidden="true">
          <div className="loading-invoice-paper">
            <span className="loading-invoice-brand" />
            <span className="loading-invoice-title">INVOICE</span>
            <span className="loading-invoice-rule" />
            <span className="loading-invoice-line loading-line-one" />
            <span className="loading-invoice-line loading-line-two" />
            <span className="loading-invoice-line loading-line-three" />
            <span className="loading-invoice-row loading-row-one" />
            <span className="loading-invoice-row loading-row-two" />
            <span className="loading-invoice-row loading-row-three" />
            <span className="loading-invoice-total" />
            <span className="loading-invoice-signature" />
          </div>
          <span className="loading-invoice-pen" />
          <span className="loading-invoice-check"><svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg></span>
          <span className="loading-invoice-complete">READY</span>
        </div>
        <strong>{message}</strong>
        <span className="invoice-loading-caption">Preparing your invoice workspace</span>
      </div>
    </div>
  );
}
