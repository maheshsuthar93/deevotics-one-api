import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { hashPassword, signToken } from "../src/modules/auth/auth.service.js";

const url = new URL(env.DATABASE_URL);
assert.ok(env.NODE_ENV !== "production" && ["localhost","127.0.0.1"].includes(url.hostname)
  && url.pathname === "/smartindone" && env.PLATFORM_JWT_SECRET, "Requires local Deevotics One development settings");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert.ok(address && typeof address === "object");
const base = "http://127.0.0.1:" + address.port + "/api";
const ids: string[] = [];
const email = randomUUID()+"@example.test";
const password = randomUUID();
const newPassword = randomUUID();
const accountId = randomUUID();

async function api(path: string, status: number, token?: string, body?: object, method = body ? "POST" : "GET") {
  const response = await fetch(base + path, {
    method, body: JSON.stringify(body), headers: {
      "Content-Type": "application/json", "X-Company-Id": ids[1] ?? "",
      ...(token && {Authorization: "Bearer " + token}),
    },
  });
  const result = await response.json() as any;
  assert.equal(response.status, status, method + " " + path + " " + result.message);
  assert.ok(!JSON.stringify(result).includes("passwordHash"));
  return result.data;
}

try {
  await prisma.platformUser.create({data:{id:accountId, name:"Integration test",email,passwordHash:await hashPassword(password)}});
  const login = "/platform/auth/login";
  const me = "/platform/auth/me";
  const session = await api(login,200,undefined,{email,password});
  const token = session.accessToken;
  assert.equal((await api(me,200,token)).id,accountId);
  await api("/auth/login",401,undefined,{email,password});
  const claims = JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString());
  for (const invalid of [{exp:1},{iss:"invalid"},{aud:"invalid"},{role:"ADMIN"}]) {
    await api(me,401,signToken(env.PLATFORM_JWT_SECRET!,{...claims,...invalid}));
  }
  for (const path of ["/orders","/users","/factories","/company/subscription","/companies"]) await api(path,401,token);
  for (const path of ["/payments","/invoices","/subscription-plans","/subscriptions","/subscription-dashboard"]) await api("/platform"+path,200,token);
  for (const name of ["A","B"]) {
    const company=await api("/platform/companies",201,token,{name:"Test "+name+randomUUID()});
    ids.push(company.id);
  }
  const [a,b]=ids;
  const admin={email:randomUUID()+"@example.test",password,name:"Test Admin",role:"ADMIN"};
  const user=await api("/platform/companies/"+a+"/users",201,token,admin);
  await api("/platform/companies/"+b+"/users",201,token,{...admin,email:randomUUID()+"@example.test"});
  await api("/platform/companies/"+a+"/factories",200,token);
  const company=(await api("/auth/login",200,undefined,{email:admin.email,password})).accessToken;
  for(const path of [me,"/platform/companies","/platform/subscriptions","/platform/payments"]) await api(path,401,company);
  await api("/users",403,company);
  const plan = await prisma.subscriptionPlan.findUniqueOrThrow({
    where: { code: "QUOTATION" },
  });
  // Seed a removable trial fixture. The billing service writes append-only history.
  const now = new Date();
  await prisma.companySubscription.create({
    data: {
      companyId: a,
      planId: plan.id,
      status: "TRIAL",
      licensedFactoryCount: 0,
      planNameSnapshot: plan.name,
      featuresSnapshot: plan.features ?? {},
      unitPriceSnapshot: plan.monthlyPricePerFactory,
      totalAmountSnapshot: 0,
      currency: plan.currency,
      trialStartAt: now,
      trialEndAt: new Date(now.getTime() + 7 * 86400000),
    },
  });
  assert.deepEqual((await api("/users",200,company)).map((u:any)=>u.id),[user.id]);
  await api("/companies/"+b,404,company);
  await api("/platform/companies/"+b+"/users/"+user.id,404,token,{status:"INACTIVE"},"PUT");
  await api("/users/"+user.id,403,company,{status:"INACTIVE"},"PUT");
  await api("/company/subscription/invoices",200,company);
  await api("/platform/companies/"+a+"/users",400,token,{...admin,factoryId:randomUUID()});
  await api("/users",403,company,{...admin,role:"SALES",companyId:b});
  await api("/users",400,company,{...admin,role:"SUPER_ADMIN"});
  await api("/users",201,company,{...admin,role:"SALES",email:randomUUID()+"@example.test"});
  await api("/platform/companies/"+a,200,token,{isActive:false},"PUT");
  await api("/users",403,company);
  await api("/platform/companies/"+a,200,token,{isActive:true},"PUT");
  await api("/platform/companies/"+a+"/users/"+user.id,200,token,{status:"INACTIVE"},"PUT");
  await api("/users",401,company);
  await api("/platform/auth/change-password",200,token,{currentPassword:password,newPassword});
  await api(me,401,token);
  const fresh=(await api(login,200,undefined,{email,password:newPassword})).accessToken;
  await api("/platform/auth/logout",200,fresh,{});
  await api(me,401,fresh);
  const active=(await api(login,200,undefined,{email,password:newPassword})).accessToken;
  await prisma.platformUser.update({where:{id:accountId},data:{isActive:false}});
  await api(me,401,active);
  for(let i=0;i<6;i++) await api(login,400,undefined,{});
  await api(login,429,undefined,{});
  console.log("Platform isolation and session checks passed");
} finally {
  server.close();
  await prisma.$transaction([
    prisma.companySubscription.deleteMany({where:{companyId:{in:ids}}}),
    prisma.user.deleteMany({where:{companyId:{in:ids}}}),
    prisma.processType.deleteMany({where:{companyId:{in:ids}}}),
    prisma.company.deleteMany({where:{id:{in:ids}}}),
    prisma.platformUser.deleteMany({where:{id:accountId}}),
  ]);
  await prisma.$disconnect();
}
