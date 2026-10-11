# Hệ thống Quản lý Bồi thường Bảo hiểm – Backend C# (.NET 8)

> Tài liệu thiết kế & hướng dẫn triển khai backend dựa trên mô hình dữ liệu ban đầu gồm 10 bảng:
> `Customer`, `InsurancePolicy`, `Benefit`, `Claim`, `MedicalRecord`, `ClaimDocument`, `ClaimExpense`, `ClaimAssessment`, `ClaimPayment`, `ClaimHistory`.

---

## Mục lục

1. [Tổng quan](#1-tổng-quan)
2. [Công nghệ sử dụng](#2-công-nghệ-sử-dụng)
3. [Mô hình dữ liệu (ERD)](#3-mô-hình-dữ-liệu-erd)
4. [Kiến trúc & cấu trúc solution](#4-kiến-trúc--cấu-trúc-solution)
5. [Domain Layer](#5-domain-layer)
6. [Infrastructure Layer (EF Core)](#6-infrastructure-layer-ef-core)
7. [Application Layer](#7-application-layer)
8. [API Layer](#8-api-layer)
9. [Quy trình nghiệp vụ & State Machine](#9-quy-trình-nghiệp-vụ--state-machine)
10. [Quy tắc tính toán bồi thường](#10-quy-tắc-tính-toán-bồi-thường)
11. [Bảo mật & phân quyền](#11-bảo-mật--phân-quyền)
12. [Kiểm thử](#12-kiểm-thử)
13. [Cấu hình & chạy dự án](#13-cấu-hình--chạy-dự-án)
14. [Lộ trình mở rộng](#14-lộ-trình-mở-rộng)

---

## 1. Tổng quan

Hệ thống phục vụ nghiệp vụ **giải quyết quyền lợi bảo hiểm (claim)**:

1. Khách hàng nộp yêu cầu bồi thường dựa trên một hợp đồng bảo hiểm.
2. Hồ sơ y tế, chứng từ và chi phí được ghi nhận & xác minh.
3. Thẩm định viên (assessor) đánh giá từng khoản chi phí theo quyền lợi (Benefit) của hợp đồng.
4. Hệ thống tính số tiền được chi trả, tạo lệnh thanh toán.
5. Mọi thay đổi trạng thái được lưu vết trong `ClaimHistory` để kiểm toán.

### Các bảng bổ sung cần thiết

Mô hình ban đầu tham chiếu `ProviderID`, `AssessorID`, `PayeeID`, `UserID` nhưng chưa có bảng tương ứng. Tài liệu này bổ sung các bảng tối thiểu:

| Bảng bổ sung | Mục đích |
|---|---|
| `Provider` | Cơ sở y tế (bệnh viện, phòng khám) |
| `Payee` | Người thụ hưởng khoản chi trả (khách hàng hoặc cơ sở y tế) |
| `AppUser` | Người dùng hệ thống (nhân viên tiếp nhận, thẩm định viên, kế toán…) |

---

## 2. Công nghệ sử dụng

| Thành phần | Lựa chọn |
|---|---|
| Runtime | .NET 8 (LTS), C# 12 |
| Web framework | ASP.NET Core Web API (Controllers) |
| ORM | Entity Framework Core 8 |
| CSDL | SQL Server (có thể đổi sang PostgreSQL) |
| Validation | FluentValidation |
| Mapping | Mapster hoặc ánh xạ thủ công |
| Xác thực | JWT Bearer |
| Logging | Serilog |
| Tài liệu API | Swashbuckle (Swagger/OpenAPI) |
| Test | xUnit, FluentAssertions, Moq, Testcontainers |

---

## 3. Mô hình dữ liệu (ERD)

```mermaid
erDiagram
    Customer ||--o{ InsurancePolicy : "sở hữu"
    InsurancePolicy ||--o{ Benefit : "gồm"
    InsurancePolicy ||--o{ Claim : "phát sinh"
    Claim ||--o| MedicalRecord : "có"
    Claim ||--o{ ClaimDocument : "đính kèm"
    Claim ||--o{ ClaimExpense : "gồm"
    Claim ||--o{ ClaimAssessment : "được thẩm định"
    Claim ||--o{ ClaimPayment : "được chi trả"
    Claim ||--o{ ClaimHistory : "lưu vết"
    Provider ||--o{ MedicalRecord : "điều trị"
    Payee ||--o{ ClaimPayment : "nhận tiền"
    AppUser ||--o{ ClaimAssessment : "thẩm định"
    AppUser ||--o{ ClaimHistory : "thực hiện"

    Customer {
        long CustomerId PK
        string FullName
        date DateOfBirth
    }
    InsurancePolicy {
        long PolicyId PK
        long CustomerId FK
        date StartDate
        date EndDate
        string PolicyStatus
    }
    Benefit {
        long BenefitId PK
        long PolicyId FK
        string BenefitType
        decimal LimitAmount
        decimal CopayRate
        decimal DeductibleAmount
    }
    Claim {
        long ClaimId PK
        long PolicyId FK
        string ClaimType
        date ClaimDate
        decimal ClaimAmount
        string ClaimStatus
    }
    MedicalRecord {
        long RecordId PK
        long ClaimId FK
        long ProviderId FK
        string DiagnosisCode
        date AdmissionDate
        date DischargeDate
    }
    ClaimDocument {
        long DocumentId PK
        long ClaimId FK
        string DocumentType
        string FilePath
        string VerificationStatus
    }
    ClaimExpense {
        long ExpenseId PK
        long ClaimId FK
        string ExpenseType
        decimal RequestedAmount
        decimal EligibleAmount
        decimal RejectedAmount
    }
    ClaimAssessment {
        long AssessmentId PK
        long ClaimId FK
        long AssessorId FK
        string Decision
        decimal ApprovedAmount
        string Reason
    }
    ClaimPayment {
        long PaymentId PK
        long ClaimId FK
        long PayeeId FK
        decimal PaymentAmount
        date PaymentDate
        string PaymentStatus
    }
    ClaimHistory {
        long HistoryId PK
        long ClaimId FK
        long UserId FK
        string OldStatus
        string NewStatus
        datetime ChangedAt
    }
```

### Quan hệ & ràng buộc chính

| Quan hệ | Loại | Ghi chú |
|---|---|---|
| Customer → InsurancePolicy | 1 – N | Một khách hàng có nhiều hợp đồng |
| InsurancePolicy → Benefit | 1 – N | Mỗi hợp đồng có nhiều quyền lợi |
| InsurancePolicy → Claim | 1 – N | Claim phải nằm trong thời hạn hiệu lực hợp đồng |
| Claim → MedicalRecord | 1 – 0..1 | Chỉ bắt buộc với claim y tế |
| Claim → ClaimExpense / ClaimDocument | 1 – N | |
| Claim → ClaimAssessment | 1 – N | Cho phép thẩm định lại, lấy bản mới nhất |
| Claim → ClaimPayment | 1 – N | Hỗ trợ chi trả nhiều đợt |
| Claim → ClaimHistory | 1 – N | Append-only |

---

## 4. Kiến trúc & cấu trúc solution

Sử dụng **Clean Architecture** với 4 project chính:

```
InsuranceClaims/
├── InsuranceClaims.sln
├── src/
│   ├── InsuranceClaims.Domain/
│   │   ├── Common/
│   │   │   ├── BaseEntity.cs
│   │   │   └── DomainException.cs
│   │   ├── Entities/
│   │   │   ├── Customer.cs
│   │   │   ├── InsurancePolicy.cs
│   │   │   ├── Benefit.cs
│   │   │   ├── Claim.cs
│   │   │   ├── MedicalRecord.cs
│   │   │   ├── ClaimDocument.cs
│   │   │   ├── ClaimExpense.cs
│   │   │   ├── ClaimAssessment.cs
│   │   │   ├── ClaimPayment.cs
│   │   │   ├── ClaimHistory.cs
│   │   │   ├── Provider.cs
│   │   │   ├── Payee.cs
│   │   │   └── AppUser.cs
│   │   ├── Enums/
│   │   │   └── Enums.cs
│   │   └── Services/
│   │       └── ClaimStateMachine.cs
│   │
│   ├── InsuranceClaims.Application/
│   │   ├── Abstractions/
│   │   │   ├── IClaimService.cs
│   │   │   ├── IClaimCalculator.cs
│   │   │   ├── ICurrentUser.cs
│   │   │   └── IFileStorage.cs
│   │   ├── DTOs/
│   │   ├── Validators/
│   │   ├── Services/
│   │   │   ├── ClaimService.cs
│   │   │   └── ClaimCalculator.cs
│   │   └── DependencyInjection.cs
│   │
│   ├── InsuranceClaims.Infrastructure/
│   │   ├── Persistence/
│   │   │   ├── AppDbContext.cs
│   │   │   ├── Configurations/
│   │   │   └── Migrations/
│   │   ├── Storage/
│   │   │   └── LocalFileStorage.cs
│   │   └── DependencyInjection.cs
│   │
│   └── InsuranceClaims.Api/
│       ├── Controllers/
│       ├── Middleware/
│       │   └── ExceptionHandlingMiddleware.cs
│       ├── Program.cs
│       └── appsettings.json
│
└── tests/
    ├── InsuranceClaims.Domain.Tests/
    ├── InsuranceClaims.Application.Tests/
    └── InsuranceClaims.Api.IntegrationTests/
```

**Quy tắc phụ thuộc:** `Api → Application → Domain` và `Infrastructure → Application → Domain`. Domain không phụ thuộc project nào.

Khởi tạo nhanh:

```bash
dotnet new sln -n InsuranceClaims
dotnet new classlib -n InsuranceClaims.Domain -o src/InsuranceClaims.Domain
dotnet new classlib -n InsuranceClaims.Application -o src/InsuranceClaims.Application
dotnet new classlib -n InsuranceClaims.Infrastructure -o src/InsuranceClaims.Infrastructure
dotnet new webapi -n InsuranceClaims.Api -o src/InsuranceClaims.Api --use-controllers

dotnet sln add src/**/*.csproj
dotnet add src/InsuranceClaims.Application reference src/InsuranceClaims.Domain
dotnet add src/InsuranceClaims.Infrastructure reference src/InsuranceClaims.Application
dotnet add src/InsuranceClaims.Api reference src/InsuranceClaims.Application src/InsuranceClaims.Infrastructure

dotnet add src/InsuranceClaims.Infrastructure package Microsoft.EntityFrameworkCore.SqlServer
dotnet add src/InsuranceClaims.Infrastructure package Microsoft.EntityFrameworkCore.Design
dotnet add src/InsuranceClaims.Application package FluentValidation.DependencyInjectionExtensions
dotnet add src/InsuranceClaims.Api package Microsoft.AspNetCore.Authentication.JwtBearer
dotnet add src/InsuranceClaims.Api package Serilog.AspNetCore
```

---

## 5. Domain Layer

### 5.1 Enums

```csharp
namespace InsuranceClaims.Domain.Enums;

public enum PolicyStatus { Active, Suspended, Expired, Cancelled }

public enum ClaimType { Outpatient, Inpatient, Dental, Maternity, Accident, Other }

public enum ClaimStatus
{
    Draft,
    Submitted,
    DocumentVerification,
    NeedMoreInfo,
    UnderAssessment,
    Approved,
    PartiallyApproved,
    Rejected,
    PaymentPending,
    Paid,
    Closed,
    Cancelled
}

public enum BenefitType { Outpatient, Inpatient, Surgery, Dental, Maternity, Medication, Other }

public enum DocumentType { ClaimForm, Invoice, Prescription, DischargeSummary, LabResult, IdCard, Other }

public enum VerificationStatus { Pending, Verified, Rejected }

public enum AssessmentDecision { Approve, PartialApprove, Reject, RequestInfo }

public enum PaymentStatus { Pending, Processing, Completed, Failed, Cancelled }
```

### 5.2 Base entity & exception

```csharp
namespace InsuranceClaims.Domain.Common;

public abstract class BaseEntity
{
    public DateTime CreatedAt { get; protected set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}

public class DomainException : Exception
{
    public DomainException(string message) : base(message) { }
}
```

### 5.3 Entities

```csharp
namespace InsuranceClaims.Domain.Entities;

public class Customer : BaseEntity
{
    public long CustomerId { get; set; }
    public string FullName { get; set; } = default!;
    public DateOnly DateOfBirth { get; set; }

    public ICollection<InsurancePolicy> Policies { get; set; } = new List<InsurancePolicy>();
}

public class InsurancePolicy : BaseEntity
{
    public long PolicyId { get; set; }
    public long CustomerId { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public PolicyStatus PolicyStatus { get; set; }

    public Customer Customer { get; set; } = default!;
    public ICollection<Benefit> Benefits { get; set; } = new List<Benefit>();
    public ICollection<Claim> Claims { get; set; } = new List<Claim>();

    public bool IsEffectiveOn(DateOnly date) =>
        PolicyStatus == PolicyStatus.Active && date >= StartDate && date <= EndDate;
}

public class Benefit : BaseEntity
{
    public long BenefitId { get; set; }
    public long PolicyId { get; set; }
    public BenefitType BenefitType { get; set; }
    public decimal LimitAmount { get; set; }        // hạn mức tối đa
    public decimal CopayRate { get; set; }          // 0.00 – 1.00 (phần KH tự chi trả)
    public decimal DeductibleAmount { get; set; }   // mức miễn thường

    public InsurancePolicy Policy { get; set; } = default!;
}
```

```csharp
public class Claim : BaseEntity
{
    public long ClaimId { get; set; }
    public long PolicyId { get; set; }
    public ClaimType ClaimType { get; set; }
    public DateOnly ClaimDate { get; set; }
    public decimal ClaimAmount { get; set; }
    public ClaimStatus ClaimStatus { get; private set; } = ClaimStatus.Draft;
    public byte[] RowVersion { get; set; } = default!;   // optimistic concurrency

    public InsurancePolicy Policy { get; set; } = default!;
    public MedicalRecord? MedicalRecord { get; set; }
    public ICollection<ClaimDocument> Documents { get; set; } = new List<ClaimDocument>();
    public ICollection<ClaimExpense> Expenses { get; set; } = new List<ClaimExpense>();
    public ICollection<ClaimAssessment> Assessments { get; set; } = new List<ClaimAssessment>();
    public ICollection<ClaimPayment> Payments { get; set; } = new List<ClaimPayment>();
    public ICollection<ClaimHistory> History { get; set; } = new List<ClaimHistory>();

    /// <summary>Chuyển trạng thái + ghi lịch sử. Luôn dùng method này thay vì set trực tiếp.</summary>
    public void ChangeStatus(ClaimStatus newStatus, long userId)
    {
        if (!ClaimStateMachine.CanTransition(ClaimStatus, newStatus))
            throw new DomainException(
                $"Không thể chuyển claim từ {ClaimStatus} sang {newStatus}.");

        History.Add(new ClaimHistory
        {
            ClaimId = ClaimId,
            UserId = userId,
            OldStatus = ClaimStatus,
            NewStatus = newStatus,
            ChangedAt = DateTime.UtcNow
        });

        ClaimStatus = newStatus;
        UpdatedAt = DateTime.UtcNow;
    }

    public void RecalculateClaimAmount() =>
        ClaimAmount = Expenses.Sum(e => e.RequestedAmount);
}

public class MedicalRecord : BaseEntity
{
    public long RecordId { get; set; }
    public long ClaimId { get; set; }
    public long ProviderId { get; set; }
    public string DiagnosisCode { get; set; } = default!;   // ICD-10
    public DateOnly AdmissionDate { get; set; }
    public DateOnly? DischargeDate { get; set; }

    public Claim Claim { get; set; } = default!;
    public Provider Provider { get; set; } = default!;
}

public class ClaimDocument : BaseEntity
{
    public long DocumentId { get; set; }
    public long ClaimId { get; set; }
    public DocumentType DocumentType { get; set; }
    public string FilePath { get; set; } = default!;
    public VerificationStatus VerificationStatus { get; set; } = VerificationStatus.Pending;

    public Claim Claim { get; set; } = default!;
}

public class ClaimExpense : BaseEntity
{
    public long ExpenseId { get; set; }
    public long ClaimId { get; set; }
    public BenefitType ExpenseType { get; set; }
    public decimal RequestedAmount { get; set; }
    public decimal EligibleAmount { get; set; }
    public decimal RejectedAmount { get; set; }

    public Claim Claim { get; set; } = default!;
}

public class ClaimAssessment : BaseEntity
{
    public long AssessmentId { get; set; }
    public long ClaimId { get; set; }
    public long AssessorId { get; set; }
    public AssessmentDecision Decision { get; set; }
    public decimal ApprovedAmount { get; set; }
    public string? Reason { get; set; }

    public Claim Claim { get; set; } = default!;
    public AppUser Assessor { get; set; } = default!;
}

public class ClaimPayment : BaseEntity
{
    public long PaymentId { get; set; }
    public long ClaimId { get; set; }
    public long PayeeId { get; set; }
    public decimal PaymentAmount { get; set; }
    public DateOnly? PaymentDate { get; set; }
    public PaymentStatus PaymentStatus { get; set; } = PaymentStatus.Pending;

    public Claim Claim { get; set; } = default!;
    public Payee Payee { get; set; } = default!;
}

public class ClaimHistory
{
    public long HistoryId { get; set; }
    public long ClaimId { get; set; }
    public long UserId { get; set; }
    public ClaimStatus OldStatus { get; set; }
    public ClaimStatus NewStatus { get; set; }
    public DateTime ChangedAt { get; set; }

    public Claim Claim { get; set; } = default!;
    public AppUser User { get; set; } = default!;
}

// ---- Bảng bổ sung ----
public class Provider : BaseEntity
{
    public long ProviderId { get; set; }
    public string Name { get; set; } = default!;
    public string? LicenseNumber { get; set; }
    public bool IsNetworkProvider { get; set; }
}

public class Payee : BaseEntity
{
    public long PayeeId { get; set; }
    public string Name { get; set; } = default!;
    public string BankAccountNumber { get; set; } = default!;
    public string BankName { get; set; } = default!;
    public long? CustomerId { get; set; }
    public long? ProviderId { get; set; }
}

public class AppUser : BaseEntity
{
    public long UserId { get; set; }
    public string UserName { get; set; } = default!;
    public string Email { get; set; } = default!;
    public string Role { get; set; } = default!;   // Intake, Assessor, Finance, Admin
    public bool IsActive { get; set; } = true;
}
```

### 5.4 Claim State Machine

```csharp
namespace InsuranceClaims.Domain.Services;

public static class ClaimStateMachine
{
    private static readonly Dictionary<ClaimStatus, ClaimStatus[]> Transitions = new()
    {
        [ClaimStatus.Draft]                = [ClaimStatus.Submitted, ClaimStatus.Cancelled],
        [ClaimStatus.Submitted]            = [ClaimStatus.DocumentVerification, ClaimStatus.Cancelled],
        [ClaimStatus.DocumentVerification] = [ClaimStatus.UnderAssessment, ClaimStatus.NeedMoreInfo, ClaimStatus.Rejected],
        [ClaimStatus.NeedMoreInfo]         = [ClaimStatus.DocumentVerification, ClaimStatus.Cancelled],
        [ClaimStatus.UnderAssessment]      = [ClaimStatus.Approved, ClaimStatus.PartiallyApproved, ClaimStatus.Rejected, ClaimStatus.NeedMoreInfo],
        [ClaimStatus.Approved]             = [ClaimStatus.PaymentPending],
        [ClaimStatus.PartiallyApproved]    = [ClaimStatus.PaymentPending],
        [ClaimStatus.PaymentPending]       = [ClaimStatus.Paid],
        [ClaimStatus.Paid]                 = [ClaimStatus.Closed],
        [ClaimStatus.Rejected]             = [ClaimStatus.Closed],
        [ClaimStatus.Closed]               = [],
        [ClaimStatus.Cancelled]            = []
    };

    public static bool CanTransition(ClaimStatus from, ClaimStatus to) =>
        Transitions.TryGetValue(from, out var allowed) && allowed.Contains(to);
}
```

---

## 6. Infrastructure Layer (EF Core)

### 6.1 DbContext

```csharp
namespace InsuranceClaims.Infrastructure.Persistence;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<InsurancePolicy> Policies => Set<InsurancePolicy>();
    public DbSet<Benefit> Benefits => Set<Benefit>();
    public DbSet<Claim> Claims => Set<Claim>();
    public DbSet<MedicalRecord> MedicalRecords => Set<MedicalRecord>();
    public DbSet<ClaimDocument> ClaimDocuments => Set<ClaimDocument>();
    public DbSet<ClaimExpense> ClaimExpenses => Set<ClaimExpense>();
    public DbSet<ClaimAssessment> ClaimAssessments => Set<ClaimAssessment>();
    public DbSet<ClaimPayment> ClaimPayments => Set<ClaimPayment>();
    public DbSet<ClaimHistory> ClaimHistories => Set<ClaimHistory>();
    public DbSet<Provider> Providers => Set<Provider>();
    public DbSet<Payee> Payees => Set<Payee>();
    public DbSet<AppUser> Users => Set<AppUser>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        builder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
        base.OnModelCreating(builder);
    }
}
```

### 6.2 Entity configurations (ví dụ tiêu biểu)

```csharp
public class ClaimConfiguration : IEntityTypeConfiguration<Claim>
{
    public void Configure(EntityTypeBuilder<Claim> b)
    {
        b.ToTable("Claim");
        b.HasKey(x => x.ClaimId);

        b.Property(x => x.ClaimType).HasConversion<string>().HasMaxLength(30);
        b.Property(x => x.ClaimStatus).HasConversion<string>().HasMaxLength(30);
        b.Property(x => x.ClaimAmount).HasPrecision(18, 2);
        b.Property(x => x.RowVersion).IsRowVersion();

        b.HasOne(x => x.Policy).WithMany(p => p.Claims)
         .HasForeignKey(x => x.PolicyId).OnDelete(DeleteBehavior.Restrict);

        b.HasOne(x => x.MedicalRecord).WithOne(m => m.Claim)
         .HasForeignKey<MedicalRecord>(m => m.ClaimId);

        b.HasMany(x => x.Expenses).WithOne(e => e.Claim).HasForeignKey(e => e.ClaimId);
        b.HasMany(x => x.Documents).WithOne(d => d.Claim).HasForeignKey(d => d.ClaimId);
        b.HasMany(x => x.Assessments).WithOne(a => a.Claim).HasForeignKey(a => a.ClaimId);
        b.HasMany(x => x.Payments).WithOne(p => p.Claim).HasForeignKey(p => p.ClaimId);
        b.HasMany(x => x.History).WithOne(h => h.Claim).HasForeignKey(h => h.ClaimId);

        b.HasIndex(x => new { x.PolicyId, x.ClaimDate });
        b.HasIndex(x => x.ClaimStatus);
    }
}

public class BenefitConfiguration : IEntityTypeConfiguration<Benefit>
{
    public void Configure(EntityTypeBuilder<Benefit> b)
    {
        b.ToTable("Benefit", t =>
        {
            t.HasCheckConstraint("CK_Benefit_CopayRate", "[CopayRate] >= 0 AND [CopayRate] <= 1");
            t.HasCheckConstraint("CK_Benefit_Limit", "[LimitAmount] >= 0");
        });
        b.HasKey(x => x.BenefitId);
        b.Property(x => x.BenefitType).HasConversion<string>().HasMaxLength(30);
        b.Property(x => x.LimitAmount).HasPrecision(18, 2);
        b.Property(x => x.DeductibleAmount).HasPrecision(18, 2);
        b.Property(x => x.CopayRate).HasPrecision(5, 4);

        // Một hợp đồng chỉ có một dòng benefit cho mỗi loại quyền lợi
        b.HasIndex(x => new { x.PolicyId, x.BenefitType }).IsUnique();
    }
}

public class ClaimExpenseConfiguration : IEntityTypeConfiguration<ClaimExpense>
{
    public void Configure(EntityTypeBuilder<ClaimExpense> b)
    {
        b.ToTable("ClaimExpense", t =>
            t.HasCheckConstraint("CK_ClaimExpense_Amounts",
                "[EligibleAmount] + [RejectedAmount] <= [RequestedAmount]"));
        b.HasKey(x => x.ExpenseId);
        b.Property(x => x.ExpenseType).HasConversion<string>().HasMaxLength(30);
        b.Property(x => x.RequestedAmount).HasPrecision(18, 2);
        b.Property(x => x.EligibleAmount).HasPrecision(18, 2);
        b.Property(x => x.RejectedAmount).HasPrecision(18, 2);
    }
}

public class ClaimHistoryConfiguration : IEntityTypeConfiguration<ClaimHistory>
{
    public void Configure(EntityTypeBuilder<ClaimHistory> b)
    {
        b.ToTable("ClaimHistory");
        b.HasKey(x => x.HistoryId);
        b.Property(x => x.OldStatus).HasConversion<string>().HasMaxLength(30);
        b.Property(x => x.NewStatus).HasConversion<string>().HasMaxLength(30);
        b.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId)
         .OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.ClaimId, x.ChangedAt });
    }
}
```

> Các configuration còn lại (`Customer`, `InsurancePolicy`, `MedicalRecord`, `ClaimDocument`, `ClaimAssessment`, `ClaimPayment`, …) viết tương tự: đặt tên bảng, `HasConversion<string>()` cho enum, `HasPrecision(18,2)` cho tiền, `OnDelete(Restrict)` cho FK.

### 6.3 Đăng ký dịch vụ

```csharp
public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<AppDbContext>(o =>
            o.UseSqlServer(config.GetConnectionString("Default")));
        services.AddScoped<IFileStorage, LocalFileStorage>();
        return services;
    }
}
```

### 6.4 Migration

```bash
dotnet ef migrations add InitialCreate \
  -p src/InsuranceClaims.Infrastructure -s src/InsuranceClaims.Api
dotnet ef database update \
  -p src/InsuranceClaims.Infrastructure -s src/InsuranceClaims.Api
```

---

## 7. Application Layer

### 7.1 DTOs

```csharp
namespace InsuranceClaims.Application.DTOs;

public record CreateClaimRequest(
    long PolicyId,
    ClaimType ClaimType,
    DateOnly ClaimDate,
    MedicalRecordDto? MedicalRecord,
    List<CreateExpenseDto> Expenses);

public record MedicalRecordDto(
    long ProviderId, string DiagnosisCode,
    DateOnly AdmissionDate, DateOnly? DischargeDate);

public record CreateExpenseDto(BenefitType ExpenseType, decimal RequestedAmount);

public record VerifyDocumentRequest(VerificationStatus Status, string? Note);

public record AssessClaimRequest(
    AssessmentDecision Decision,
    string? Reason,
    List<ExpenseOverrideDto>? Overrides);

public record ExpenseOverrideDto(long ExpenseId, decimal EligibleAmount, decimal RejectedAmount);

public record CreatePaymentRequest(long PayeeId, decimal Amount);

public record ClaimSummaryDto(
    long ClaimId, long PolicyId, string CustomerName, ClaimType ClaimType,
    DateOnly ClaimDate, decimal ClaimAmount, decimal ApprovedAmount, ClaimStatus Status);

public record ClaimDetailDto(
    long ClaimId, long PolicyId, ClaimType ClaimType, DateOnly ClaimDate,
    decimal ClaimAmount, ClaimStatus Status,
    MedicalRecordDto? MedicalRecord,
    IReadOnlyList<ExpenseDto> Expenses,
    IReadOnlyList<DocumentDto> Documents,
    IReadOnlyList<AssessmentDto> Assessments,
    IReadOnlyList<PaymentDto> Payments,
    IReadOnlyList<HistoryDto> History);

public record ExpenseDto(long ExpenseId, BenefitType ExpenseType,
    decimal RequestedAmount, decimal EligibleAmount, decimal RejectedAmount);
public record DocumentDto(long DocumentId, DocumentType Type, string FilePath, VerificationStatus Status);
public record AssessmentDto(long AssessmentId, long AssessorId, AssessmentDecision Decision,
    decimal ApprovedAmount, string? Reason, DateTime CreatedAt);
public record PaymentDto(long PaymentId, long PayeeId, decimal Amount, DateOnly? PaymentDate, PaymentStatus Status);
public record HistoryDto(ClaimStatus OldStatus, ClaimStatus NewStatus, long UserId, DateTime ChangedAt);

public record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);
```

### 7.2 Validators (FluentValidation)

```csharp
public class CreateClaimRequestValidator : AbstractValidator<CreateClaimRequest>
{
    public CreateClaimRequestValidator()
    {
        RuleFor(x => x.PolicyId).GreaterThan(0);
        RuleFor(x => x.ClaimDate).LessThanOrEqualTo(DateOnly.FromDateTime(DateTime.UtcNow));
        RuleFor(x => x.Expenses).NotEmpty().WithMessage("Claim phải có ít nhất một khoản chi phí.");
        RuleForEach(x => x.Expenses).ChildRules(e =>
            e.RuleFor(v => v.RequestedAmount).GreaterThan(0));

        When(x => x.MedicalRecord is not null, () =>
        {
            RuleFor(x => x.MedicalRecord!.DiagnosisCode).NotEmpty().MaximumLength(10);
            RuleFor(x => x.MedicalRecord!.DischargeDate)
                .GreaterThanOrEqualTo(x => x.MedicalRecord!.AdmissionDate)
                .When(x => x.MedicalRecord!.DischargeDate.HasValue);
        });
    }
}

public class AssessClaimRequestValidator : AbstractValidator<AssessClaimRequest>
{
    public AssessClaimRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty()
            .When(x => x.Decision is AssessmentDecision.Reject or AssessmentDecision.RequestInfo)
            .WithMessage("Bắt buộc nhập lý do khi từ chối hoặc yêu cầu bổ sung.");
    }
}
```

### 7.3 Bộ tính toán bồi thường

```csharp
namespace InsuranceClaims.Application.Services;

public record ExpenseCalculation(long ExpenseId, decimal Eligible, decimal Rejected);
public record ClaimCalculation(IReadOnlyList<ExpenseCalculation> Lines, decimal TotalPayable);

public interface IClaimCalculator
{
    ClaimCalculation Calculate(Claim claim, IReadOnlyCollection<Benefit> benefits,
        IReadOnlyDictionary<BenefitType, decimal> alreadyPaidByBenefit);
}

public class ClaimCalculator : IClaimCalculator
{
    public ClaimCalculation Calculate(
        Claim claim,
        IReadOnlyCollection<Benefit> benefits,
        IReadOnlyDictionary<BenefitType, decimal> alreadyPaidByBenefit)
    {
        var lines = new List<ExpenseCalculation>();
        decimal total = 0;

        foreach (var group in claim.Expenses.GroupBy(e => e.ExpenseType))
        {
            var benefit = benefits.FirstOrDefault(b => b.BenefitType == group.Key);
            if (benefit is null)
            {
                // Không có quyền lợi tương ứng => từ chối toàn bộ nhóm
                lines.AddRange(group.Select(e =>
                    new ExpenseCalculation(e.ExpenseId, 0, e.RequestedAmount)));
                continue;
            }

            decimal deductibleLeft = benefit.DeductibleAmount;
            decimal limitLeft = Math.Max(0,
                benefit.LimitAmount - alreadyPaidByBenefit.GetValueOrDefault(group.Key));

            foreach (var e in group.OrderBy(x => x.ExpenseId))
            {
                // 1) Trừ mức miễn thường
                var afterDeductible = e.RequestedAmount;
                var usedDeductible = Math.Min(deductibleLeft, afterDeductible);
                afterDeductible -= usedDeductible;
                deductibleLeft -= usedDeductible;

                // 2) Áp dụng đồng chi trả (copay)
                var afterCopay = Math.Round(afterDeductible * (1 - benefit.CopayRate), 2,
                    MidpointRounding.AwayFromZero);

                // 3) Giới hạn bởi hạn mức còn lại
                var eligible = Math.Min(afterCopay, limitLeft);
                limitLeft -= eligible;

                lines.Add(new ExpenseCalculation(e.ExpenseId, eligible, e.RequestedAmount - eligible));
                total += eligible;
            }
        }

        return new ClaimCalculation(lines, total);
    }
}
```

### 7.4 Service interface

```csharp
public interface IClaimService
{
    Task<long> CreateAsync(CreateClaimRequest request, CancellationToken ct);
    Task SubmitAsync(long claimId, CancellationToken ct);
    Task<DocumentDto> UploadDocumentAsync(long claimId, DocumentType type,
        Stream content, string fileName, CancellationToken ct);
    Task VerifyDocumentAsync(long claimId, long documentId, VerifyDocumentRequest req, CancellationToken ct);
    Task<ClaimCalculation> PreviewAssessmentAsync(long claimId, CancellationToken ct);
    Task AssessAsync(long claimId, AssessClaimRequest request, CancellationToken ct);
    Task<long> CreatePaymentAsync(long claimId, CreatePaymentRequest req, CancellationToken ct);
    Task CompletePaymentAsync(long claimId, long paymentId, CancellationToken ct);
    Task CancelAsync(long claimId, CancellationToken ct);
    Task<ClaimDetailDto> GetAsync(long claimId, CancellationToken ct);
    Task<PagedResult<ClaimSummaryDto>> SearchAsync(ClaimStatus? status, long? policyId,
        DateOnly? from, DateOnly? to, int page, int pageSize, CancellationToken ct);
}
```

### 7.5 Service implementation (các phương thức trọng tâm)

```csharp
public class ClaimService : IClaimService
{
    private readonly AppDbContext _db;
    private readonly IClaimCalculator _calculator;
    private readonly ICurrentUser _user;
    private readonly IFileStorage _storage;

    public ClaimService(AppDbContext db, IClaimCalculator calculator,
        ICurrentUser user, IFileStorage storage)
        => (_db, _calculator, _user, _storage) = (db, calculator, user, storage);

    public async Task<long> CreateAsync(CreateClaimRequest req, CancellationToken ct)
    {
        var policy = await _db.Policies
            .Include(p => p.Benefits)
            .FirstOrDefaultAsync(p => p.PolicyId == req.PolicyId, ct)
            ?? throw new NotFoundException("Không tìm thấy hợp đồng bảo hiểm.");

        if (!policy.IsEffectiveOn(req.ClaimDate))
            throw new DomainException("Hợp đồng không có hiệu lực tại ngày yêu cầu bồi thường.");

        var claim = new Claim
        {
            PolicyId = policy.PolicyId,
            ClaimType = req.ClaimType,
            ClaimDate = req.ClaimDate,
            Expenses = req.Expenses.Select(e => new ClaimExpense
            {
                ExpenseType = e.ExpenseType,
                RequestedAmount = e.RequestedAmount
            }).ToList()
        };
        claim.RecalculateClaimAmount();

        if (req.MedicalRecord is { } m)
            claim.MedicalRecord = new MedicalRecord
            {
                ProviderId = m.ProviderId,
                DiagnosisCode = m.DiagnosisCode,
                AdmissionDate = m.AdmissionDate,
                DischargeDate = m.DischargeDate
            };

        _db.Claims.Add(claim);
        await _db.SaveChangesAsync(ct);
        return claim.ClaimId;
    }

    public async Task SubmitAsync(long claimId, CancellationToken ct)
    {
        var claim = await LoadAsync(claimId, ct);
        claim.ChangeStatus(ClaimStatus.Submitted, _user.UserId);
        claim.ChangeStatus(ClaimStatus.DocumentVerification, _user.UserId);
        await _db.SaveChangesAsync(ct);
    }

    public async Task VerifyDocumentAsync(long claimId, long documentId,
        VerifyDocumentRequest req, CancellationToken ct)
    {
        var claim = await _db.Claims.Include(c => c.Documents)
            .FirstOrDefaultAsync(c => c.ClaimId == claimId, ct)
            ?? throw new NotFoundException("Không tìm thấy claim.");

        var doc = claim.Documents.FirstOrDefault(d => d.DocumentId == documentId)
            ?? throw new NotFoundException("Không tìm thấy chứng từ.");

        doc.VerificationStatus = req.Status;

        // Khi mọi chứng từ đã xác minh => chuyển sang thẩm định
        if (claim.ClaimStatus == ClaimStatus.DocumentVerification
            && claim.Documents.Count > 0
            && claim.Documents.All(d => d.VerificationStatus == VerificationStatus.Verified))
        {
            claim.ChangeStatus(ClaimStatus.UnderAssessment, _user.UserId);
        }
        else if (req.Status == VerificationStatus.Rejected
                 && claim.ClaimStatus == ClaimStatus.DocumentVerification)
        {
            claim.ChangeStatus(ClaimStatus.NeedMoreInfo, _user.UserId);
        }

        await _db.SaveChangesAsync(ct);
    }

    public async Task<ClaimCalculation> PreviewAssessmentAsync(long claimId, CancellationToken ct)
    {
        var claim = await _db.Claims
            .Include(c => c.Expenses)
            .Include(c => c.Policy).ThenInclude(p => p.Benefits)
            .FirstOrDefaultAsync(c => c.ClaimId == claimId, ct)
            ?? throw new NotFoundException("Không tìm thấy claim.");

        var paid = await GetPaidByBenefitAsync(claim, ct);
        return _calculator.Calculate(claim, claim.Policy.Benefits.ToList(), paid);
    }

    public async Task AssessAsync(long claimId, AssessClaimRequest req, CancellationToken ct)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var claim = await _db.Claims
            .Include(c => c.Expenses)
            .Include(c => c.Policy).ThenInclude(p => p.Benefits)
            .FirstOrDefaultAsync(c => c.ClaimId == claimId, ct)
            ?? throw new NotFoundException("Không tìm thấy claim.");

        if (claim.ClaimStatus != ClaimStatus.UnderAssessment)
            throw new DomainException("Claim chưa ở trạng thái thẩm định.");

        decimal approved = 0;

        if (req.Decision is AssessmentDecision.Approve or AssessmentDecision.PartialApprove)
        {
            var paid = await GetPaidByBenefitAsync(claim, ct);
            var calc = _calculator.Calculate(claim, claim.Policy.Benefits.ToList(), paid);

            foreach (var line in calc.Lines)
            {
                var exp = claim.Expenses.First(e => e.ExpenseId == line.ExpenseId);
                var over = req.Overrides?.FirstOrDefault(o => o.ExpenseId == exp.ExpenseId);

                exp.EligibleAmount = over?.EligibleAmount ?? line.Eligible;
                exp.RejectedAmount = over?.RejectedAmount ?? line.Rejected;
            }
            approved = claim.Expenses.Sum(e => e.EligibleAmount);
        }

        _db.ClaimAssessments.Add(new ClaimAssessment
        {
            ClaimId = claim.ClaimId,
            AssessorId = _user.UserId,
            Decision = req.Decision,
            ApprovedAmount = approved,
            Reason = req.Reason
        });

        var newStatus = req.Decision switch
        {
            AssessmentDecision.Approve when approved >= claim.ClaimAmount => ClaimStatus.Approved,
            AssessmentDecision.Approve or AssessmentDecision.PartialApprove => ClaimStatus.PartiallyApproved,
            AssessmentDecision.Reject => ClaimStatus.Rejected,
            AssessmentDecision.RequestInfo => ClaimStatus.NeedMoreInfo,
            _ => throw new DomainException("Quyết định không hợp lệ.")
        };
        claim.ChangeStatus(newStatus, _user.UserId);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<long> CreatePaymentAsync(long claimId, CreatePaymentRequest req, CancellationToken ct)
    {
        var claim = await _db.Claims
            .Include(c => c.Payments)
            .Include(c => c.Assessments)
            .FirstOrDefaultAsync(c => c.ClaimId == claimId, ct)
            ?? throw new NotFoundException("Không tìm thấy claim.");

        if (claim.ClaimStatus is not (ClaimStatus.Approved or ClaimStatus.PartiallyApproved
                                      or ClaimStatus.PaymentPending))
            throw new DomainException("Claim chưa được duyệt để chi trả.");

        var approved = claim.Assessments.OrderByDescending(a => a.AssessmentId).First().ApprovedAmount;
        var alreadyScheduled = claim.Payments
            .Where(p => p.PaymentStatus != PaymentStatus.Cancelled && p.PaymentStatus != PaymentStatus.Failed)
            .Sum(p => p.PaymentAmount);

        if (alreadyScheduled + req.Amount > approved)
            throw new DomainException("Tổng chi trả vượt quá số tiền được duyệt.");

        var payment = new ClaimPayment
        {
            ClaimId = claim.ClaimId,
            PayeeId = req.PayeeId,
            PaymentAmount = req.Amount
        };
        claim.Payments.Add(payment);

        if (claim.ClaimStatus != ClaimStatus.PaymentPending)
            claim.ChangeStatus(ClaimStatus.PaymentPending, _user.UserId);

        await _db.SaveChangesAsync(ct);
        return payment.PaymentId;
    }

    public async Task CompletePaymentAsync(long claimId, long paymentId, CancellationToken ct)
    {
        var claim = await _db.Claims
            .Include(c => c.Payments)
            .Include(c => c.Assessments)
            .FirstOrDefaultAsync(c => c.ClaimId == claimId, ct)
            ?? throw new NotFoundException("Không tìm thấy claim.");

        var payment = claim.Payments.FirstOrDefault(p => p.PaymentId == paymentId)
            ?? throw new NotFoundException("Không tìm thấy lệnh thanh toán.");

        payment.PaymentStatus = PaymentStatus.Completed;
        payment.PaymentDate = DateOnly.FromDateTime(DateTime.UtcNow);

        var approved = claim.Assessments.OrderByDescending(a => a.AssessmentId).First().ApprovedAmount;
        var paidTotal = claim.Payments.Where(p => p.PaymentStatus == PaymentStatus.Completed)
                                      .Sum(p => p.PaymentAmount);

        if (paidTotal >= approved)
            claim.ChangeStatus(ClaimStatus.Paid, _user.UserId);

        await _db.SaveChangesAsync(ct);
    }

    // --- helpers ---
    private async Task<Claim> LoadAsync(long id, CancellationToken ct) =>
        await _db.Claims.FirstOrDefaultAsync(c => c.ClaimId == id, ct)
        ?? throw new NotFoundException("Không tìm thấy claim.");

    /// <summary>Tổng tiền đã chi trả trước đó theo từng loại quyền lợi trong cùng hợp đồng.</summary>
    private async Task<Dictionary<BenefitType, decimal>> GetPaidByBenefitAsync(Claim claim, CancellationToken ct) =>
        await _db.ClaimExpenses
            .Where(e => e.Claim.PolicyId == claim.PolicyId
                     && e.ClaimId != claim.ClaimId
                     && (e.Claim.ClaimStatus == ClaimStatus.Approved
                      || e.Claim.ClaimStatus == ClaimStatus.PartiallyApproved
                      || e.Claim.ClaimStatus == ClaimStatus.PaymentPending
                      || e.Claim.ClaimStatus == ClaimStatus.Paid
                      || e.Claim.ClaimStatus == ClaimStatus.Closed))
            .GroupBy(e => e.ExpenseType)
            .Select(g => new { g.Key, Sum = g.Sum(x => x.EligibleAmount) })
            .ToDictionaryAsync(x => x.Key, x => x.Sum, ct);
}
```

### 7.6 Đăng ký Application

```csharp
public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<IClaimService, ClaimService>();
        services.AddScoped<IClaimCalculator, ClaimCalculator>();
        services.AddValidatorsFromAssemblyContaining<CreateClaimRequestValidator>();
        return services;
    }
}
```

---

## 8. API Layer

### 8.1 Danh sách endpoint

| Method | Endpoint | Mô tả | Vai trò |
|---|---|---|---|
| `POST` | `/api/claims` | Tạo claim (Draft) | Intake |
| `GET` | `/api/claims` | Tìm kiếm, phân trang | Intake, Assessor, Finance |
| `GET` | `/api/claims/{id}` | Chi tiết claim | Tất cả |
| `POST` | `/api/claims/{id}/submit` | Nộp hồ sơ | Intake |
| `POST` | `/api/claims/{id}/cancel` | Huỷ claim | Intake |
| `POST` | `/api/claims/{id}/documents` | Tải chứng từ lên | Intake |
| `PUT` | `/api/claims/{id}/documents/{docId}/verification` | Xác minh chứng từ | Intake |
| `GET` | `/api/claims/{id}/assessment/preview` | Xem trước kết quả tính toán | Assessor |
| `POST` | `/api/claims/{id}/assessment` | Ra quyết định thẩm định | Assessor |
| `POST` | `/api/claims/{id}/payments` | Tạo lệnh thanh toán | Finance |
| `POST` | `/api/claims/{id}/payments/{paymentId}/complete` | Xác nhận đã chi | Finance |
| `GET` | `/api/claims/{id}/history` | Lịch sử trạng thái | Tất cả |
| `GET` | `/api/policies/{id}/benefits` | Quyền lợi của hợp đồng | Tất cả |

### 8.2 ClaimsController

```csharp
[ApiController]
[Route("api/claims")]
[Authorize]
public class ClaimsController : ControllerBase
{
    private readonly IClaimService _service;
    public ClaimsController(IClaimService service) => _service = service;

    [HttpPost]
    [Authorize(Roles = "Intake,Admin")]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Create(CreateClaimRequest request, CancellationToken ct)
    {
        var id = await _service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(Get), new { id }, new { claimId = id });
    }

    [HttpGet]
    public async Task<ActionResult<PagedResult<ClaimSummaryDto>>> Search(
        [FromQuery] ClaimStatus? status, [FromQuery] long? policyId,
        [FromQuery] DateOnly? from, [FromQuery] DateOnly? to,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
        => Ok(await _service.SearchAsync(status, policyId, from, to, page, Math.Min(pageSize, 100), ct));

    [HttpGet("{id:long}")]
    public async Task<ActionResult<ClaimDetailDto>> Get(long id, CancellationToken ct)
        => Ok(await _service.GetAsync(id, ct));

    [HttpPost("{id:long}/submit")]
    [Authorize(Roles = "Intake,Admin")]
    public async Task<IActionResult> Submit(long id, CancellationToken ct)
    {
        await _service.SubmitAsync(id, ct);
        return NoContent();
    }

    [HttpPost("{id:long}/documents")]
    [Authorize(Roles = "Intake,Admin")]
    [RequestSizeLimit(20_000_000)]
    public async Task<ActionResult<DocumentDto>> Upload(
        long id, [FromForm] DocumentType type, IFormFile file, CancellationToken ct)
    {
        await using var stream = file.OpenReadStream();
        return Ok(await _service.UploadDocumentAsync(id, type, stream, file.FileName, ct));
    }

    [HttpPut("{id:long}/documents/{docId:long}/verification")]
    [Authorize(Roles = "Intake,Admin")]
    public async Task<IActionResult> Verify(long id, long docId,
        VerifyDocumentRequest request, CancellationToken ct)
    {
        await _service.VerifyDocumentAsync(id, docId, request, ct);
        return NoContent();
    }

    [HttpGet("{id:long}/assessment/preview")]
    [Authorize(Roles = "Assessor,Admin")]
    public async Task<ActionResult<ClaimCalculation>> Preview(long id, CancellationToken ct)
        => Ok(await _service.PreviewAssessmentAsync(id, ct));

    [HttpPost("{id:long}/assessment")]
    [Authorize(Roles = "Assessor,Admin")]
    public async Task<IActionResult> Assess(long id, AssessClaimRequest request, CancellationToken ct)
    {
        await _service.AssessAsync(id, request, ct);
        return NoContent();
    }

    [HttpPost("{id:long}/payments")]
    [Authorize(Roles = "Finance,Admin")]
    public async Task<IActionResult> CreatePayment(long id, CreatePaymentRequest request, CancellationToken ct)
    {
        var paymentId = await _service.CreatePaymentAsync(id, request, ct);
        return Created($"api/claims/{id}/payments/{paymentId}", new { paymentId });
    }

    [HttpPost("{id:long}/payments/{paymentId:long}/complete")]
    [Authorize(Roles = "Finance,Admin")]
    public async Task<IActionResult> CompletePayment(long id, long paymentId, CancellationToken ct)
    {
        await _service.CompletePaymentAsync(id, paymentId, ct);
        return NoContent();
    }

    [HttpPost("{id:long}/cancel")]
    [Authorize(Roles = "Intake,Admin")]
    public async Task<IActionResult> Cancel(long id, CancellationToken ct)
    {
        await _service.CancelAsync(id, ct);
        return NoContent();
    }
}
```

### 8.3 Middleware xử lý lỗi tập trung

```csharp
public class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
        => (_next, _logger) = (next, logger);

    public async Task InvokeAsync(HttpContext ctx)
    {
        try { await _next(ctx); }
        catch (Exception ex)
        {
            var (status, title) = ex switch
            {
                NotFoundException        => (404, "Không tìm thấy"),
                DomainException          => (422, "Vi phạm quy tắc nghiệp vụ"),
                ValidationException      => (400, "Dữ liệu không hợp lệ"),
                DbUpdateConcurrencyException => (409, "Dữ liệu đã bị thay đổi bởi người khác"),
                _                        => (500, "Lỗi hệ thống")
            };

            if (status == 500) _logger.LogError(ex, "Unhandled exception");

            ctx.Response.StatusCode = status;
            await ctx.Response.WriteAsJsonAsync(new ProblemDetails
            {
                Status = status,
                Title = title,
                Detail = status == 500 ? null : ex.Message
            });
        }
    }
}
```

### 8.4 Program.cs

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.Host.UseSerilog((ctx, cfg) => cfg.ReadFrom.Configuration(ctx.Configuration).WriteTo.Console());

builder.Services
    .AddApplication()
    .AddInfrastructure(builder.Configuration);

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, CurrentUser>();

builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        var jwt = builder.Configuration.GetSection("Jwt");
        o.TokenValidationParameters = new()
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwt["Issuer"],
            ValidAudience = jwt["Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt["Key"]!))
        };
    });
builder.Services.AddAuthorization();

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

app.UseMiddleware<ExceptionHandlingMiddleware>();
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
app.UseHttpsRedirection();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.Run();

public partial class Program { }   // phục vụ integration test
```

`ICurrentUser`:

```csharp
public interface ICurrentUser { long UserId { get; } string Role { get; } }

public class CurrentUser : ICurrentUser
{
    private readonly IHttpContextAccessor _accessor;
    public CurrentUser(IHttpContextAccessor accessor) => _accessor = accessor;

    public long UserId => long.Parse(
        _accessor.HttpContext!.User.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? throw new UnauthorizedAccessException());

    public string Role => _accessor.HttpContext!.User.FindFirstValue(ClaimTypes.Role) ?? "";
}
```

---

## 9. Quy trình nghiệp vụ & State Machine

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Submitted: Nộp hồ sơ
    Draft --> Cancelled
    Submitted --> DocumentVerification
    DocumentVerification --> UnderAssessment: Chứng từ hợp lệ
    DocumentVerification --> NeedMoreInfo: Thiếu / sai chứng từ
    DocumentVerification --> Rejected
    NeedMoreInfo --> DocumentVerification: Bổ sung
    NeedMoreInfo --> Cancelled
    UnderAssessment --> Approved
    UnderAssessment --> PartiallyApproved
    UnderAssessment --> Rejected
    UnderAssessment --> NeedMoreInfo
    Approved --> PaymentPending
    PartiallyApproved --> PaymentPending
    PaymentPending --> Paid
    Paid --> Closed
    Rejected --> Closed
    Closed --> [*]
    Cancelled --> [*]
```

### Quy tắc nghiệp vụ chính

| # | Quy tắc |
|---|---|
| 1 | Claim chỉ được tạo khi hợp đồng `Active` và `ClaimDate` nằm trong `[StartDate, EndDate]`. |
| 2 | Mọi chuyển trạng thái phải qua `Claim.ChangeStatus()` để bảo đảm hợp lệ và có bản ghi `ClaimHistory`. |
| 3 | Chỉ được thẩm định khi claim ở `UnderAssessment`. |
| 4 | `EligibleAmount + RejectedAmount ≤ RequestedAmount` cho mỗi khoản chi phí. |
| 5 | Tổng chi trả (không tính lệnh `Failed`/`Cancelled`) không được vượt `ApprovedAmount` của lần thẩm định mới nhất. |
| 6 | Người thẩm định không được thẩm định claim do chính mình nhập (phân tách nhiệm vụ). |
| 7 | `ClaimHistory` chỉ thêm mới, không sửa/xoá. |

---

## 10. Quy tắc tính toán bồi thường

Với mỗi nhóm chi phí cùng `BenefitType`:

```
1. AfterDeductible = RequestedAmount - min(DeductibleLeft, RequestedAmount)
2. AfterCopay      = AfterDeductible × (1 − CopayRate)
3. Eligible        = min(AfterCopay, LimitAmount − ĐãChiTrướcĐó)
4. Rejected        = RequestedAmount − Eligible
```

**Ví dụ:** Quyền lợi `Inpatient` có `LimitAmount = 100,000,000`, `CopayRate = 0.20`, `DeductibleAmount = 2,000,000`; chưa chi trả trước đó. Khoản chi phí yêu cầu 30,000,000:

| Bước | Giá trị |
|---|---|
| Sau miễn thường | 30,000,000 − 2,000,000 = 28,000,000 |
| Sau đồng chi trả 20% | 28,000,000 × 0.8 = 22,400,000 |
| Hạn mức còn lại | 100,000,000 |
| **Eligible** | **22,400,000** |
| **Rejected** | **7,600,000** |

> Thẩm định viên có thể ghi đè (`Overrides`) từng dòng chi phí, nhưng hệ thống vẫn lưu cả kết quả đề xuất và lý do trong `ClaimAssessment.Reason`.

---

## 11. Bảo mật & phân quyền

| Vai trò | Quyền |
|---|---|
| `Intake` | Tạo/nộp/huỷ claim, tải & xác minh chứng từ |
| `Assessor` | Xem trước & ra quyết định thẩm định |
| `Finance` | Tạo & xác nhận lệnh thanh toán |
| `Admin` | Toàn quyền, quản lý người dùng |

Khuyến nghị:

- **JWT** có thời hạn ngắn + refresh token; khoá ký lưu trong secret store (Azure Key Vault, User Secrets…), không commit vào repo.
- **Mã hoá/ẩn dữ liệu nhạy cảm:** `DiagnosisCode`, số tài khoản ngân hàng; không ghi log dữ liệu y tế.
- **Tệp chứng từ:** kiểm tra định dạng (PDF/JPG/PNG), giới hạn dung lượng, quét virus, lưu ngoài thư mục web, đặt tên bằng GUID.
- **Kiểm soát truy cập theo đối tượng:** kiểm tra người dùng có quyền xem claim đó (ví dụ theo chi nhánh/khu vực).
- **Optimistic concurrency** qua `RowVersion` để tránh hai người cùng thẩm định một claim.
- **Audit:** `ClaimHistory` + Serilog; cân nhắc SQL Server temporal tables cho `ClaimAssessment` và `ClaimPayment`.
- **Rate limiting** (`AddRateLimiter`) và CORS chặt chẽ.
- Tuân thủ quy định bảo vệ dữ liệu cá nhân (ví dụ Nghị định 13/2023/NĐ-CP tại Việt Nam).

---

## 12. Kiểm thử

### Unit test – State machine

```csharp
public class ClaimStateMachineTests
{
    [Theory]
    [InlineData(ClaimStatus.Draft, ClaimStatus.Submitted, true)]
    [InlineData(ClaimStatus.UnderAssessment, ClaimStatus.Approved, true)]
    [InlineData(ClaimStatus.Draft, ClaimStatus.Paid, false)]
    [InlineData(ClaimStatus.Closed, ClaimStatus.Draft, false)]
    public void CanTransition_ReturnsExpected(ClaimStatus from, ClaimStatus to, bool expected)
        => ClaimStateMachine.CanTransition(from, to).Should().Be(expected);
}
```

### Unit test – Calculator

```csharp
public class ClaimCalculatorTests
{
    [Fact]
    public void Applies_Deductible_Copay_And_Limit()
    {
        var claim = new Claim
        {
            Expenses = { new ClaimExpense { ExpenseId = 1, ExpenseType = BenefitType.Inpatient, RequestedAmount = 30_000_000m } }
        };
        var benefits = new[]
        {
            new Benefit { BenefitType = BenefitType.Inpatient, LimitAmount = 100_000_000m,
                          CopayRate = 0.2m, DeductibleAmount = 2_000_000m }
        };

        var result = new ClaimCalculator().Calculate(claim, benefits, new Dictionary<BenefitType, decimal>());

        result.TotalPayable.Should().Be(22_400_000m);
        result.Lines.Single().Rejected.Should().Be(7_600_000m);
    }

    [Fact]
    public void Caps_By_Remaining_Limit()
    {
        var claim = new Claim
        {
            Expenses = { new ClaimExpense { ExpenseId = 1, ExpenseType = BenefitType.Dental, RequestedAmount = 10_000_000m } }
        };
        var benefits = new[]
        {
            new Benefit { BenefitType = BenefitType.Dental, LimitAmount = 5_000_000m, CopayRate = 0m, DeductibleAmount = 0m }
        };
        var paid = new Dictionary<BenefitType, decimal> { [BenefitType.Dental] = 3_000_000m };

        var result = new ClaimCalculator().Calculate(claim, benefits, paid);

        result.TotalPayable.Should().Be(2_000_000m);
    }
}
```

### Integration test

Dùng `WebApplicationFactory<Program>` + **Testcontainers** (SQL Server) để kiểm thử luồng đầy đủ: tạo claim → nộp → xác minh chứng từ → thẩm định → chi trả → `Paid`.

---

## 13. Cấu hình & chạy dự án

### `appsettings.json`

```json
{
  "ConnectionStrings": {
    "Default": "Server=localhost,1433;Database=InsuranceClaims;User Id=sa;Password=<your-password>;TrustServerCertificate=True"
  },
  "Jwt": {
    "Issuer": "InsuranceClaims",
    "Audience": "InsuranceClaims.Client",
    "Key": "<dùng-user-secrets-hoặc-key-vault>"
  },
  "Storage": { "RootPath": "/var/data/claim-documents" },
  "Serilog": {
    "MinimumLevel": { "Default": "Information", "Override": { "Microsoft": "Warning" } }
  }
}
```

### Chạy cục bộ

```bash
# 1. Khởi động SQL Server bằng Docker
docker run -e "ACCEPT_EULA=Y" -e "MSSQL_SA_PASSWORD=<your-password>" \
  -p 1433:1433 -d mcr.microsoft.com/mssql/server:2022-latest

# 2. Áp dụng migration
dotnet ef database update -p src/InsuranceClaims.Infrastructure -s src/InsuranceClaims.Api

# 3. Chạy API
dotnet run --project src/InsuranceClaims.Api

# 4. Mở Swagger: https://localhost:5001/swagger
```

### Dockerfile (API)

```dockerfile
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish src/InsuranceClaims.Api -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
COPY --from=build /app .
ENTRYPOINT ["dotnet", "InsuranceClaims.Api.dll"]
```

---

## 14. Lộ trình mở rộng

| Giai đoạn | Nội dung |
|---|---|
| **MVP** | CRUD claim, tải chứng từ, thẩm định thủ công, chi trả, lịch sử |
| **v1.1** | Bộ quy tắc tự động duyệt (auto-adjudication) cho claim giá trị thấp |
| **v1.2** | Phát hiện gian lận (claim trùng, tần suất bất thường, nhà cung cấp rủi ro) |
| **v1.3** | Tích hợp cổng thanh toán/ngân hàng, đối soát tự động |
| **v2.0** | Thông báo (email/SMS/Zalo) theo thay đổi trạng thái; cổng khách hàng tự theo dõi |
| **v2.1** | Domain events + Outbox pattern, message broker (RabbitMQ/Azure Service Bus) |
| **v2.2** | Báo cáo & dashboard (tỷ lệ bồi thường, thời gian xử lý trung bình, chi phí theo nhà cung cấp) |
| **v2.3** | OCR chứng từ, tra cứu mã ICD-10 chuẩn hoá |

---

*Tài liệu này là bản thiết kế khởi điểm; cần điều chỉnh theo quy định pháp lý, sản phẩm bảo hiểm và quy trình vận hành cụ thể của doanh nghiệp.*
