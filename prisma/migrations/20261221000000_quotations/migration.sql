-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'CONVERTED');

-- CreateEnum
CREATE TYPE "QuotationUnit" AS ENUM ('PCS', 'SET', 'SQFT', 'SQM', 'RFT', 'METER', 'LUMPSUM');

-- CreateEnum
CREATE TYPE "QuotationDiscountType" AS ENUM ('NONE', 'PERCENTAGE', 'FIXED');

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "address" TEXT,
ADD COLUMN     "gstin" TEXT,
ADD COLUMN     "quotationLogoUrl" TEXT;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "quotationId" TEXT;

-- CreateTable
CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "discountType" "QuotationDiscountType" NOT NULL DEFAULT 'NONE',
    "discountValue" DECIMAL(18,2) NOT NULL,
    "subtotal" DECIMAL(18,2) NOT NULL,
    "discountAmount" DECIMAL(18,2) NOT NULL,
    "taxableAmount" DECIMAL(18,2) NOT NULL,
    "taxAmount" DECIMAL(18,2) NOT NULL,
    "totalAmount" DECIMAL(18,2) NOT NULL,
    "cgstAmount" DECIMAL(18,2) NOT NULL,
    "sgstAmount" DECIMAL(18,2) NOT NULL,
    "igstAmount" DECIMAL(18,2) NOT NULL,
    "companyId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "projectId" TEXT,
    "createdById" TEXT NOT NULL,
    "quotationNo" TEXT NOT NULL,
    "quotationDate" DATE NOT NULL,
    "validUntil" DATE,
    "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "interstate" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "termsAndConditions" TEXT,
    "sentAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "convertedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "expiredAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationItem" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "discountType" "QuotationDiscountType" NOT NULL DEFAULT 'NONE',
    "discountValue" DECIMAL(18,2) NOT NULL,
    "subtotal" DECIMAL(18,2) NOT NULL,
    "discountAmount" DECIMAL(18,2) NOT NULL,
    "taxableAmount" DECIMAL(18,2) NOT NULL,
    "taxAmount" DECIMAL(18,2) NOT NULL,
    "totalAmount" DECIMAL(18,2) NOT NULL,
    "cgstAmount" DECIMAL(18,2) NOT NULL,
    "sgstAmount" DECIMAL(18,2) NOT NULL,
    "igstAmount" DECIMAL(18,2) NOT NULL,
    "quotationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "unit" "QuotationUnit" NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "manual" BOOLEAN NOT NULL,
    "taxRate" DECIMAL(5,2) NOT NULL,
    "unitPrice" DECIMAL(18,2) NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "measurement" DECIMAL(22,8) NOT NULL,
    "billableQuantity" DECIMAL(24,8) NOT NULL,
    "allocatedDiscount" DECIMAL(18,2) NOT NULL,
    "width" DECIMAL(12,3),
    "height" DECIMAL(12,3),
    "depth" DECIMAL(12,3),
    "length" DECIMAL(12,3),

    CONSTRAINT "QuotationItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Quotation_companyId_status_validUntil_idx" ON "Quotation"("companyId", "status", "validUntil");

-- CreateIndex
CREATE INDEX "Quotation_companyId_customerId_projectId_idx" ON "Quotation"("companyId", "customerId", "projectId");

-- CreateIndex
CREATE INDEX "Quotation_companyId_quotationDate_idx" ON "Quotation"("companyId", "quotationDate");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_companyId_quotationNo_key" ON "Quotation"("companyId", "quotationNo");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationItem_quotationId_sortOrder_key" ON "QuotationItem"("quotationId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Order_quotationId_key" ON "Order"("quotationId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

