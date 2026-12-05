import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === "production") {
    console.error("Refusing to run seed in production");
    process.exit(1);
  }

  const adminHash = await argon2.hash("Admin123!", { type: argon2.argon2id });
  const staffHash = await argon2.hash("Staff123!", { type: argon2.argon2id });

  await prisma.user.upsert({
    where: { email: "admin@tchrists.com" },
    update: {
      name: "Admin User",
      role: "admin",
      status: "active",
      passwordHash: adminHash,
    },
    create: {
      name: "Admin User",
      email: "admin@tchrists.com",
      role: "admin",
      status: "active",
      passwordHash: adminHash,
    },
  });

  await prisma.user.upsert({
    where: { email: "staff@tchrists.com" },
    update: {
      name: "Staff User",
      role: "staff",
      status: "active",
      passwordHash: staffHash,
    },
    create: {
      name: "Staff User",
      email: "staff@tchrists.com",
      role: "staff",
      status: "active",
      passwordHash: staffHash,
    },
  });

  await prisma.orgSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      name: "Tchrists FoM",
      defaultCpdRef:
        "RABGA: ind/82525/jd-aplcert /UKLRS:155425/UKRLP:10081887",
      signatoryAuthorised: "Authorised Signatory",
      signatoryAcademic: "Academic Signatory",
      signatoryAccreditation: "Accreditation Signatory",
    },
  });

  await prisma.srNoSequence.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, value: 0 },
  });

  const sampleCerts = [
    { title: "Applied Certificate", defaultDuration: "6 months" },
    { title: "Diploma in Ministry", defaultDuration: "12 months" },
  ];

  for (const c of sampleCerts) {
    await prisma.certification.upsert({
      where: { title: c.title },
      update: { defaultDuration: c.defaultDuration, active: true },
      create: { ...c, active: true },
    });
  }

  console.log("Seed complete:");
  console.log("  admin@tchrists.com / Admin123!");
  console.log("  staff@tchrists.com / Staff123!");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
