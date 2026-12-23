import { faker } from "@faker-js/faker";
import { and, eq } from "drizzle-orm";
import { NotFoundException } from "../common/exception";
import { getDb } from "../db";
import { sysRoles, sysUserRoles, sysUsers } from "../db/schema";

const CARD_CATALOG = [
  {
    banner: "https://tdesign.gtimg.com/tdesign-pro/cloud-server.jpg",
    name: "SSL Certificates",
    description: "Managed TLS certificate provisioning and renewal service.",
  },
  {
    banner: "https://tdesign.gtimg.com/tdesign-pro/t-sec.jpg",
    name: "Face Recognition",
    description: "Identity verification and biometric matching service.",
  },
  {
    banner: "https://tdesign.gtimg.com/tdesign-pro/ssl.jpg",
    name: "Cloud Virtual Machine",
    description: "Elastic compute instances with scalable networking.",
  },
  {
    banner: "https://tdesign.gtimg.com/tdesign-pro/face-recognition.jpg",
    name: "Cloud Database",
    description: "Managed relational database with automated backups.",
  },
  {
    banner: "https://tdesign.gtimg.com/tdesign-pro/cloud-db.jpg",
    name: "Cloud Firewall",
    description: "Centralized traffic filtering and threat protection.",
  },
] as const;

const DASHBOARD_CARDS = Array.from({ length: 48 }, (_, index) => {
  const item = CARD_CATALOG[index % CARD_CATALOG.length];
  return {
    index: index + 1,
    isSetup: index % 2 === 0,
    type: (index % CARD_CATALOG.length) + 1,
    banner: item.banner,
    name: item.name,
    description: item.description,
  };
});

export function listDashboardCards() {
  return DASHBOARD_CARDS;
}

export function listMapPoints() {
  return Array.from({ length: 200 }, () => ({
    plateNumber: `EV-${String(Math.floor(Math.random() * 90000) + 10000)}${String.fromCharCode(65 + Math.floor(Math.random() * 26))}`,
    driver: faker.person.firstName(),
    orientation: Math.floor(Math.random() * 360) + 1,
    lng: 113 + Math.random() * 1.1,
    lat: 34 + Math.random() * 1.1,
  }));
}

export async function getProfile(userId: number) {
  const db = await getDb();
  const [user] = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      email: sysUsers.email,
      status: sysUsers.status,
      remark: sysUsers.remark,
    })
    .from(sysUsers)
    .where(eq(sysUsers.id, userId))
    .limit(1);

  if (!user) {
    throw new NotFoundException("User profile not found");
  }

  const roles = await db
    .select({
      id: sysRoles.id,
      code: sysRoles.code,
      name: sysRoles.name,
    })
    .from(sysUserRoles)
    .innerJoin(sysRoles, eq(sysUserRoles.roleId, sysRoles.id))
    .where(and(eq(sysUserRoles.userId, user.id), eq(sysRoles.status, 1)));

  return {
    id: user.id,
    username: user.username,
    email: user.email || "",
    status: user.status ?? 1,
    remark: user.remark || "",
    roleIds: roles.map((role) => role.id),
    roles: roles.map((role) => role.code),
    roleNames: roles.map((role) => role.name),
    description: user.remark || "",
  };
}
