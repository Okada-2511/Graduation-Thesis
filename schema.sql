CREATE TABLE IF NOT EXISTS "customer" (
	"customer_id" CHAR(6) NOT NULL,
	"Fullname" VARCHAR(255) NOT NULL,
	"DateOfBirth" DATE NOT NULL,
	"Phone" CHAR(11) NOT NULL,
	"Email" CHAR(50) NOT NULL,
	"Address" VARCHAR(255) NOT NULL,
	"IndentityNumber" CHAR(30) NOT NULL,
	PRIMARY KEY("customer_id")
);

CREATE TABLE IF NOT EXISTS "InsurancePolicy" (
	"PolicyID" CHAR(6) NOT NULL,
	"PackageID" CHAR(6) NOT NULL,
	"customer_id" CHAR(6) NOT NULL,
	"PolicyNumber" CHAR(50) NOT NULL,
	"StartDate" DATE NOT NULL,
	"EndDate" DATE NOT NULL,
	"PremiumAmount" DECIMAL(16,2) NOT NULL,
	"PolicyStatus" CHAR(50) NOT NULL,
	"CreateAt" DATE NOT NULL,
	PRIMARY KEY("PolicyID")
);

CREATE TABLE IF NOT EXISTS "InsuranceBenefit" (
	"PolicyBenefitID" CHAR(6) NOT NULL,
	"PolicyID" CHAR(6) NOT NULL,
	"BenefitCatalogID" CHAR(6) NOT NULL,
	"LimitAmount" DECIMAL(18,2) NOT NULL,
	"CopayRate" DECIMAL(5,2) NOT NULL,
	"DebutibleAmount" DECIMAL(18,2) NOT NULL,
	"BenefitStatus" VARCHAR(50) NOT NULL,
	PRIMARY KEY("PolicyBenefitID")
);

CREATE TABLE IF NOT EXISTS "Claim" (
	"ClaimID" CHAR(6) NOT NULL,
	"PolicyID" CHAR(20) NOT NULL,
	"ClaimNumber" CHAR(50) NOT NULL,
	"ClaimType" VARCHAR(50) NOT NULL,
	"ClaimDate" DATE NOT NULL,
	"IncidentDate" DATE NOT NULL,
	"ClaimAmount" DECIMAL(18,2) NOT NULL,
	"ClaimStatus" VARCHAR(50) NOT NULL,
	"Description" VARCHAR(255) NOT NULL,
	"CreatedBy" CHAR(6) NOT NULL,
	PRIMARY KEY("ClaimID")
);

CREATE TABLE IF NOT EXISTS "MedicalRecord" (
	"RecordID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL,
	"ProviderID" CHAR(6) NOT NULL,
	"DiagnosisCode" CHAR(6) NOT NULL,
	"DiagnosisDescription" VARCHAR(255) NOT NULL,
	"AdmissionDate" DATE NOT NULL,
	"DischargeDate" DATE NOT NULL,
	"TreatmentType" VARCHAR(50) NOT NULL,
	PRIMARY KEY("RecordID")
);

CREATE TABLE IF NOT EXISTS "ClaimDocument" (
	"DocumentID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL DEFAULT '6',
	"DocumentType" VARCHAR(50) NOT NULL,
	"FilePath" VARCHAR(255) NOT NULL,
	"UploadedAt" DATE NOT NULL,
	"VerificationStatus" VARCHAR(30) NOT NULL,
	"VerifiedBy" CHAR(6) NOT NULL,
	"VerifiedAt" DATE NOT NULL,
	PRIMARY KEY("DocumentID")
);

CREATE TABLE IF NOT EXISTS "ClaimExpense" (
	"ExpenseID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL,
	"PolicyBenefitID" CHAR(6) NOT NULL,
	"ExpenseType" VARCHAR(255) NOT NULL,
	"RequestedAmount" DECIMAL(18,2) NOT NULL,
	"EligibleAmount" DECIMAL(18,2) NOT NULL,
	"RejectedAmount" DECIMAL(18,2) NOT NULL,
	"ApprovedAmount" DECIMAL(18,2) NOT NULL,
	"Reason" VARCHAR(255) NOT NULL,
	PRIMARY KEY("ExpenseID")
);

CREATE TABLE IF NOT EXISTS "ClaimAssessment" (
	"AssessmentID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL,
	"AssessorID" CHAR(6) NOT NULL,
	"Decision" VARCHAR(50) NOT NULL,
	"ApprovedAmount" DECIMAL(18,2) NOT NULL,
	"Reason" VARCHAR(255) NOT NULL,
	"AssessmentDate" DATE NOT NULL,
	PRIMARY KEY("AssessmentID")
);

CREATE TABLE IF NOT EXISTS "ClaimPayment" (
	"PaymentID" CHAR(6) NOT NULL,
	"PayeeID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL,
	"PaymentAmount" DECIMAL(18,2) NOT NULL,
	"PaymentDate" DATE NOT NULL,
	"PaymentStatus" VARCHAR(50) NOT NULL,
	PRIMARY KEY("PaymentID")
);

CREATE TABLE IF NOT EXISTS "ClaimHistory" (
	"HistoryID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL,
	"UserID" CHAR(6) NOT NULL,
	"OldStatus" VARCHAR(50) NOT NULL,
	"NewStatus" VARCHAR(50) NOT NULL,
	"ChangedAt" DATE NOT NULL,
	PRIMARY KEY("HistoryID")
);

CREATE TABLE IF NOT EXISTS "Employee" (
	"EmployeeID" CHAR(6) NOT NULL,
	"RoleID" CHAR(6) NOT NULL,
	"FullName" VARCHAR(255) NOT NULL,
	"Email" CHAR(50) NOT NULL,
	"Phone" CHAR(20) NOT NULL,
	"Department" VARCHAR(50) NOT NULL,
	"EmployeeStatus" VARCHAR(50) NOT NULL,
	PRIMARY KEY("EmployeeID")
);

CREATE TABLE IF NOT EXISTS "Role" (
	"RoleID" CHAR(6) NOT NULL,
	"RoleName" VARCHAR(255) NOT NULL,
	"RoleDescription" VARCHAR(255) NOT NULL,
	"RoleStatus" VARCHAR(50) NOT NULL,
	PRIMARY KEY("RoleID")
);

CREATE TABLE IF NOT EXISTS "InsurancePackage" (
	"PackageID" CHAR(6) NOT NULL,
	"PackageName" VARCHAR(255) NOT NULL,
	"Provider" VARCHAR(255) NOT NULL,
	"PackageType" VARCHAR(50) NOT NULL,
	"EffectiveFrom" DATE NOT NULL,
	"EffectiveTo" DATE NOT NULL,
	"PackageStatus" VARCHAR(50) NOT NULL,
	PRIMARY KEY("PackageID")
);

CREATE TABLE IF NOT EXISTS "HealcareProvider" (
	"ProviderID" CHAR(6) NOT NULL,
	"ProviderName" VARCHAR(255) NOT NULL,
	"ProviderType" VARCHAR(255) NOT NULL,
	"Address" VARCHAR(255) NOT NULL,
	"Phone" CHAR(11) NOT NULL,
	"IsCashlessNetwork" BIT(1) NOT NULL,
	"ProviderStatus" VARCHAR(50) NOT NULL,
	PRIMARY KEY("ProviderID")
);

CREATE TABLE IF NOT EXISTS "BenefitCatalog" (
	"BenefitCatalogID" CHAR(6) NOT NULL,
	"BenefitCode" CHAR(50) NOT NULL,
	"BenefitName" VARCHAR(255) NOT NULL,
	"BenefitDescripton" VARCHAR(255) NOT NULL,
	"BenefitCategory" VARCHAR(50) NOT NULL,
	"BenefitStatus" VARCHAR(50) NOT NULL,
	PRIMARY KEY("BenefitCatalogID")
);

ALTER TABLE "InsurancePolicy"
ADD FOREIGN KEY("customer_id") REFERENCES "customer"("customer_id")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "InsurancePolicy"
ADD FOREIGN KEY("PolicyID") REFERENCES "InsuranceBenefit"("PolicyID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "Claim"
ADD FOREIGN KEY("ClaimID") REFERENCES "MedicalRecord"("ClaimID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "Claim"
ADD FOREIGN KEY("ClaimID") REFERENCES "ClaimDocument"("ClaimID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "Claim"
ADD FOREIGN KEY("PolicyID") REFERENCES "InsurancePolicy"("PolicyID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "ClaimHistory"
ADD FOREIGN KEY("ClaimID") REFERENCES "Claim"("ClaimID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "ClaimExpense"
ADD FOREIGN KEY("ClaimID") REFERENCES "Claim"("ClaimID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "ClaimAssessment"
ADD FOREIGN KEY("ClaimID") REFERENCES "Claim"("PolicyID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "ClaimPayment"
ADD FOREIGN KEY("ClaimID") REFERENCES "Claim"("ClaimID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "Employee"
ADD FOREIGN KEY("RoleID") REFERENCES "Role"("RoleID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "InsurancePolicy"
ADD FOREIGN KEY("PackageID") REFERENCES "InsurancePackage"("PackageID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "Claim"
ADD FOREIGN KEY("CreatedBy") REFERENCES "Employee"("EmployeeID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "HealcareProvider"
ADD FOREIGN KEY("ProviderID") REFERENCES "MedicalRecord"("ProviderID")
ON UPDATE NO ACTION ON DELETE NO ACTION;
ALTER TABLE "InsuranceBenefit"
ADD FOREIGN KEY("BenefitCatalogID") REFERENCES "BenefitCatalog"("BenefitCatalogID")
ON UPDATE NO ACTION ON DELETE NO ACTION;