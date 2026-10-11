CREATE TABLE IF NOT EXISTS "customer" (
	"customer_id" CHAR(6) NOT NULL,
	PRIMARY KEY("customer_id")
);

CREATE TABLE IF NOT EXISTS "insurance_policy" (
	"PolicyID" CHAR(6) NOT NULL,
	"customer_id" CHAR(6) NOT NULL,
	PRIMARY KEY("PolicyID")
);

CREATE TABLE IF NOT EXISTS "Benefit" (
	"BenefitID" CHAR(6) NOT NULL,
	"PolicyID" CHAR(6) NOT NULL,
	PRIMARY KEY("BenefitID")
);

CREATE TABLE IF NOT EXISTS "Claim" (
	"ClaimID" CHAR(6) NOT NULL,
	"PolicyID" CHAR(1) NOT NULL,
	PRIMARY KEY("ClaimID")
);

CREATE TABLE IF NOT EXISTS "MedicalRecord" (
	"RecordID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL,
	"ProviderID" CHAR(6) NOT NULL,
	PRIMARY KEY("RecordID")
);

CREATE TABLE IF NOT EXISTS "ClaimDocument" (
	"DocumentID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL DEFAULT '6',
	PRIMARY KEY("DocumentID")
);

CREATE TABLE IF NOT EXISTS "ClaimExpense" (
	"ExpenseID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL,
	PRIMARY KEY("ExpenseID")
);

CREATE TABLE IF NOT EXISTS "ClaimAssessment" (
	"AssessmentID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6) NOT NULL,
	"AssessorID" CHAR(6) NOT NULL,
	PRIMARY KEY("AssessmentID")
);

CREATE TABLE IF NOT EXISTS "ClaimPayment" (
	"PaymentID" CHAR(6) NOT NULL,
	"PayeeID" CHAR(6),
	PRIMARY KEY("PaymentID")
);

CREATE TABLE IF NOT EXISTS "ClaimHistory" (
	"HistoryID" CHAR(6) NOT NULL,
	"ClaimID" CHAR(6),
	"UserID" CHAR(6),
	PRIMARY KEY("HistoryID")
);

CREATE TABLE IF NOT EXISTS "Employee" (
	"EmployeeID" CHAR(6) NOT NULL,
	PRIMARY KEY("EmployeeID")
);

CREATE TABLE IF NOT EXISTS "Role" (
	"RoleID" CHAR(6) NOT NULL,
	PRIMARY KEY("RoleID")
);