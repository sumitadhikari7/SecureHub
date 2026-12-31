import { useEffect, useRef } from "react";
import { FiX } from "react-icons/fi";

export default function AuctionPreview({ title, status, onClose, children }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog.open) dialog.showModal();
  }, []);

  function closeOnBackdrop(event) {
    if (event.target !== event.currentTarget) return;

    const { top, right, bottom, left } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right ||
        event.clientY < top || event.clientY > bottom) {
      event.currentTarget.close();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      className={`auction-preview-dialog modal-content ${status}`.trim()}
      onClick={closeOnBackdrop}
      onClose={onClose}
    >
      <form method="dialog">
        <button type="submit" className="modal-close" aria-label="Close auction preview" autoFocus>
          <FiX aria-hidden="true" />
        </button>
      </form>
      {children}
    </dialog>
  );
}
