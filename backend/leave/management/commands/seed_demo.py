from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from leave.models import LeavePolicy, LeaveRequest, PublicHoliday, SystemSetting


class Command(BaseCommand):
    help = "Seeds repeatable demo users and leave requests"

    def handle(self, *args, **options):
        User = get_user_model()
        User.objects.filter(username="admin").delete()

        manager, _ = User.objects.get_or_create(
            username="hr",
            defaults={
                "first_name": "Morgan",
                "last_name": "Lee",
                "is_staff": True,
                "is_superuser": False,
            },
        )
        manager.set_password("Demo!Hr123")
        manager.is_staff = True
        manager.is_superuser = False
        manager.first_name = "Morgan"
        manager.last_name = "Lee"
        manager.save()

        employees = [
            ("alex", "Alex", "Rivera"),
            ("sam", "Sam", "Patel"),
        ]
        for username, first_name, last_name in employees:
            employee, _ = User.objects.get_or_create(
                username=username,
                defaults={"first_name": first_name, "last_name": last_name},
            )
            employee.set_password("Demo!Employee123")
            employee.is_staff = False
            employee.is_superuser = False
            employee.first_name = first_name
            employee.last_name = last_name
            employee.save()

        alex = User.objects.get(username="alex")
        if not LeaveRequest.objects.filter(employee=alex).exists():
            today = date.today()
            LeaveRequest.objects.create(
                employee=alex,
                start_date=today + timedelta(days=14),
                end_date=today + timedelta(days=16),
                leave_type="Annual",
                reason="Family trip",
                status=LeaveRequest.Status.PENDING,
            )

        sam = User.objects.get(username="sam")
        if not LeaveRequest.objects.filter(employee=sam).exists():
            today = date.today()
            LeaveRequest.objects.create(
                employee=sam,
                start_date=today + timedelta(days=7),
                end_date=today + timedelta(days=7),
                leave_type="Personal",
                reason="Appointment",
                status=LeaveRequest.Status.APPROVED,
                hr_note="Approved",
                reviewed_by=manager,
                reviewed_at=timezone.now(),
            )

        LeavePolicy.objects.get_or_create(
            defaults={"annual_days": 20, "sick_days": 15, "personal_days": 0}
        )
        SystemSetting.objects.get_or_create(defaults={"password_reset_enabled": True})

        holidays = [
            ("New Year's Day", "2026-01-01", ""),
            ("New Year's Holiday", "2026-01-02", ""),
            ("Abolition of Slavery", "2026-02-01", ""),
            ("Thaipoosam Cavadee", "2026-02-01", "Hindu festival"),
            ("Maha Shivaratree", "2026-02-15", ""),
            ("Chinese Spring Festival", "2026-02-17", ""),
            ("Independence and Republic Day", "2026-03-12", ""),
            ("Ougadi", "2026-03-19", ""),
            ("Eid-Ul-Fitr", "2026-03-21", "Subject to moon sighting"),
            ("Labour Day", "2026-05-01", ""),
            ("Assumption Day", "2026-08-15", ""),
            ("Ganesh Chaturthi", "2026-09-15", ""),
            ("Arrival of Indentured Labourers", "2026-11-02", ""),
            ("Diwali", "2026-11-08", ""),
            ("Diwali in lieu", "2026-11-09", ""),
            ("Christmas Day", "2026-12-25", ""),
        ]
        for name, holiday_date, notes in holidays:
            parsed_date = date.fromisoformat(holiday_date)
            PublicHoliday.objects.update_or_create(
                holiday_date=parsed_date,
                name=name,
                defaults={"year": 2026, "notes": notes},
            )

        self.stdout.write(self.style.SUCCESS("Demo users and leave requests seeded"))
