import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const PRODUCTS = [
  {
    sku: "SKU-KEEB-01",
    name: "Mechanical Keyboard, 65%",
    description: "Hot-swappable 65% mechanical keyboard with brown switches.",
    category: "peripherals",
    priceInPaise: 449900,
    stock: 40,
  },
  {
    sku: "SKU-MOUSE-01",
    name: "Wireless Ergonomic Mouse",
    description: "2.4GHz wireless mouse, silent clicks, 6-month battery life.",
    category: "peripherals",
    priceInPaise: 129900,
    stock: 120,
  },
  {
    sku: "SKU-MONITOR-01",
    name: '27" QHD Monitor',
    description: "27-inch 2560x1440 IPS monitor, 100Hz refresh rate.",
    category: "displays",
    priceInPaise: 1899900,
    stock: 15,
  },
  {
    sku: "SKU-MONITOR-02",
    name: '24" FHD Monitor',
    description: "24-inch 1920x1080 IPS monitor, budget-friendly.",
    category: "displays",
    priceInPaise: 899900,
    stock: 25,
  },
  {
    sku: "SKU-DOCK-01",
    name: "USB-C Docking Station",
    description: "11-in-1 USB-C hub with HDMI, ethernet, 100W PD passthrough.",
    category: "peripherals",
    priceInPaise: 349900,
    stock: 60,
  },
  {
    sku: "SKU-CHAIR-01",
    name: "Ergonomic Office Chair",
    description: "Mesh back office chair with lumbar support and armrests.",
    category: "furniture",
    priceInPaise: 1299900,
    stock: 10,
  },
  {
    sku: "SKU-DESK-01",
    name: "Standing Desk, 120cm",
    description: "Electric height-adjustable standing desk, 120x60cm top.",
    category: "furniture",
    priceInPaise: 2499900,
    stock: 8,
  },
  {
    sku: "SKU-LAMP-01",
    name: "LED Desk Lamp",
    description: "Dimmable LED desk lamp with USB charging port.",
    category: "accessories",
    priceInPaise: 89900,
    stock: 200,
  },
  {
    sku: "SKU-WEBCAM-01",
    name: "1080p Webcam",
    description: "Full HD webcam with autofocus and built-in mic.",
    category: "peripherals",
    priceInPaise: 249900,
    stock: 75,
  },
  {
    sku: "SKU-HEADSET-01",
    name: "Noise-Cancelling Headset",
    description: "Over-ear ANC headset with boom mic, USB-C charging.",
    category: "audio",
    priceInPaise: 599900,
    stock: 50,
  },
  {
    sku: "SKU-SPEAKER-01",
    name: "Bluetooth Desk Speaker",
    description: "Compact Bluetooth speaker, 12-hour battery.",
    category: "audio",
    priceInPaise: 199900,
    stock: 90,
  },
  {
    sku: "SKU-CABLE-01",
    name: "USB-C to USB-C Cable, 2m",
    description: "Braided 100W USB-C cable, 2 meter length.",
    category: "accessories",
    priceInPaise: 49900,
    stock: 300,
  },
  {
    sku: "SKU-GRAPHICS-01",
    name: "GPU — RTX-class 12GB",
    description: "High-end discrete GPU, 12GB VRAM. Deliberately expensive.",
    category: "components",
    priceInPaise: 5499900,
    stock: 5,
  },
  {
    sku: "SKU-BLOCKED-01",
    name: "Gift Card, ₹10,000",
    description: "Open-value gift card. Blocked from agent purchase by policy (fraud risk).",
    category: "gift-cards",
    priceInPaise: 1000000,
    stock: 999,
  },
];

const POLICY = {
  name: "default",
  active: true,
  // A single transaction can never exceed this, no matter what the session budget is.
  maxPerTransactionPaise: 20_000_00, // ₹20,000
  // Total the agent may spend across a whole session/day.
  dailyCapPaise: 10_000_000, // ₹1,00,000
  // Below this, the gate auto-approves. At/above it, human confirmation is required.
  autoApproveThresholdPaise: 15_000_00, // ₹15,000
  maxPerCategoryPaise: {
    peripherals: 20_000_00,
    displays: 25_000_00,
    furniture: 30_000_00,
    accessories: 5_000_00,
    audio: 15_000_00,
    components: 60_000_00,
    "gift-cards": 0,
  },
  blockedSkus: ["SKU-BLOCKED-01"],
};

async function main() {
  console.log("Seeding catalog...");
  for (const product of PRODUCTS) {
    await prisma.product.upsert({
      where: { sku: product.sku },
      update: product,
      create: product,
    });
  }

  console.log("Seeding merchant spending policy...");
  const existing = await prisma.policy.findFirst({ where: { name: "default" } });
  if (existing) {
    await prisma.policy.update({ where: { id: existing.id }, data: POLICY });
  } else {
    await prisma.policy.create({ data: POLICY });
  }

  console.log(`Seeded ${PRODUCTS.length} products and the default policy.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
