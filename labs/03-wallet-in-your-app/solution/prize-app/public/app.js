// The page only talks to its own server. It never sees the wallet's key.
const $ = (id) => document.getElementById(id);

async function loadPrize() {
  try {
    const res = await fetch("/api/prize");
    const { prize_sat, pool_sat } = await res.json();
    $("prize").textContent = prize_sat;
    $("pool").textContent = pool_sat;
  } catch {
    $("result").textContent = "The prize app cannot reach its wallet.";
  }
}

$("claim").onclick = async () => {
  $("claim").disabled = true;
  $("result").textContent = "Paying...";
  try {
    const res = await fetch("/api/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoice: $("invoice").value }),
    });
    const body = await res.json();
    $("result").textContent = body.ok
      ? `Paid: ${body.paid_sat} sats, fee ${body.fee_sat} sats.`
      : `Not paid: ${body.error}`;
  } catch {
    $("result").textContent = "Not paid: the prize app did not answer.";
  }
  $("claim").disabled = false;
  loadPrize();
};

loadPrize();
