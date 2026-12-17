from django.conf import settings
from django.db import models
from django.db.models import Q


class LeaveRequest(models.Model):
    class LeaveType(models.TextChoices):
        ANNUAL = "Annual", "Annual"
        PERSONAL = "Personal", "Personal"
        SICK = "Sick", "Sick"
        UNPAID = "Unpaid", "Unpaid"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    employee = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="leave_requests",
    )
    start_date = models.DateField()
    end_date = models.DateField()
    leave_type = models.CharField(max_length=32, choices=LeaveType.choices)
    reason = models.CharField(max_length=500, blank=True)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
    )
    hr_note = models.CharField(max_length=500, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reviewed_leave_requests",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at",)
        constraints = [
            models.CheckConstraint(
                condition=Q(end_date__gte=models.F("start_date")),
                name="leave_end_on_or_after_start",
            ),
        ]

    def __str__(self):
        return f"{self.employee.username}: {self.start_date} to {self.end_date}"


class LeavePolicy(models.Model):
    annual_days = models.PositiveIntegerField(default=20)
    sick_days = models.PositiveIntegerField(default=15)
    personal_days = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)


class PublicHoliday(models.Model):
    name = models.CharField(max_length=160)
    holiday_date = models.DateField()
    year = models.PositiveIntegerField(db_index=True)
    notes = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ("holiday_date", "name")

    def __str__(self):
        return f"{self.name}: {self.holiday_date}"


class SystemSetting(models.Model):
    password_reset_enabled = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)


class PasswordResetRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        RESOLVED = "resolved", "Resolved"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="password_reset_requests",
    )
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    requested_at = models.DateTimeField(auto_now_add=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resolved_password_reset_requests",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-requested_at",)
        constraints = [
            models.UniqueConstraint(
                fields=("user",),
                condition=Q(status="pending"),
                name="one_pending_password_reset_per_user",
            ),
        ]


class UserProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    picture = models.ImageField(upload_to="profile_pictures/", blank=True)


class UpcomingEvent(models.Model):
    title = models.CharField(max_length=160)
    event_date = models.DateField()
    description = models.CharField(max_length=500, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_upcoming_events",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("event_date", "title")

    def __str__(self):
        return f"{self.title}: {self.event_date}"
