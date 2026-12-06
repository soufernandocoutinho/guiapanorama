export function initCountdown({ finishAt }) {
  const countdown = document.querySelector("#countdown");
  const daysElement = document.querySelector("#countdown-days");
  const hoursElement = document.querySelector("#countdown-hours");
  const minutesElement = document.querySelector("#countdown-minutes");
  const deadline = new Date(finishAt).getTime();

  function update() {
    const remaining = deadline - Date.now();

    if (remaining <= 0) {
      countdown.hidden = true;
      return;
    }

    const days = Math.floor(remaining / 86_400_000);
    const hours = Math.floor((remaining / 3_600_000) % 24);
    const minutes = Math.floor((remaining / 60_000) % 60);

    daysElement.textContent = String(days).padStart(2, "0");
    hoursElement.textContent = String(hours).padStart(2, "0");
    minutesElement.textContent = String(minutes).padStart(2, "0");
  }

  update();
  setInterval(update, 60_000);
}
