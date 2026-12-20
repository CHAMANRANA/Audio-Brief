import { toast } from "react-toastify";

export function confirmToast(
    message: string,
    onConfirm: () => void,
    confirmLabel = "Confirm",
    variant: "danger" | "primary" = "danger"
) {
    return toast(
        ({ closeToast }) => (
            <div>
                <p className="mb-2 small">{message}</p>
                <div className="d-flex gap-2">
                    <button
                        type="button"
                        className={`btn btn-sm btn-${variant}`}
                        onClick={() => {
                            closeToast?.();
                            onConfirm();
                        }}
                    >
                        {confirmLabel}
                    </button>
                    <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => closeToast?.()}
                    >
                        Cancel
                    </button>
                </div>
            </div>
        ),
        { autoClose: false, closeOnClick: false, draggable: false }
    );
}
