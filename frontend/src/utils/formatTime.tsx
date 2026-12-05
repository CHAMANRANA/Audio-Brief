
export function formatTime(time: number): string {
    if (!Number.isFinite(time) || time <= 0) {
        return "0.0";
    }

    // 2. Round to nearest tenth upfront (prevents 59.96 -> 60.0 rollover bug)
    const totalTenths = Math.round(time * 10);

    if (totalTenths === 0) {
        return "0.0";
    }

    // 3. Extract units with integer division
    const hrs = Math.trunc(totalTenths / 36000);
    const mins = Math.trunc((totalTenths % 36000) / 600);
    const secs = Math.trunc((totalTenths % 600) / 10);
    const tenths = totalTenths % 10;

    const pad = (n: number) => String(n).padStart(2, "0");

    // 4. Return only up to the largest non-zero unit
    if (hrs > 0) {
        return `${pad(hrs)}:${pad(mins)}:${pad(secs)}.${tenths}`;
    }

    if (mins > 0) {
        return `${pad(mins)}:${pad(secs)}.${tenths}`;
    }

    return `${secs}.${tenths}`;

}


