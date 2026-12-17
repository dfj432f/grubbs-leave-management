from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import (
    LeavePolicy,
    LeaveRequest,
    PasswordResetRequest,
    PublicHoliday,
    SystemSetting,
    UpcomingEvent,
    UserProfile,
)

User = get_user_model()


class LoginSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = "hr" if user.is_staff else "employee"
        token["name"] = user.get_full_name() or user.username
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        data["user"] = {
            "id": self.user.id,
            "username": self.user.username,
            "name": self.user.get_full_name() or self.user.username,
            "role": "hr" if self.user.is_staff else "employee",
        }
        return data


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, min_length=8, trim_whitespace=False)

    def validate(self, attrs):
        user = self.context["request"].user
        if not user.check_password(attrs["current_password"]):
            raise serializers.ValidationError({"current_password": "Current password is incorrect."})
        if attrs["current_password"] == attrs["new_password"]:
            raise serializers.ValidationError({"new_password": "Choose a password different from your current one."})
        return attrs


class PasswordResetRequestSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    name = serializers.CharField(source="user.get_full_name", read_only=True)

    class Meta:
        model = PasswordResetRequest
        fields = ("id", "username", "name", "status", "requested_at")
        read_only_fields = fields


class ResolvePasswordResetSerializer(serializers.Serializer):
    temporary_password = serializers.CharField(
        write_only=True,
        min_length=8,
        trim_whitespace=False,
    )


class ProfilePictureSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserProfile
        fields = ("picture",)

    def validate_picture(self, picture):
        if picture.size > 5 * 1024 * 1024:
            raise serializers.ValidationError("Profile pictures must be 5 MB or smaller.")
        return picture


class UserManagementSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "username", "name", "first_name", "last_name", "role", "is_active", "password")
        read_only_fields = ("id", "name", "role")

    name = serializers.CharField(source="get_full_name", read_only=True)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)

    def validate(self, attrs):
        role = self.initial_data.get("role")
        if role is not None and role not in ("employee", "hr"):
            raise serializers.ValidationError({"role": "Role must be employee or hr."})
        return attrs

    def get_role(self, obj):
        if obj.is_staff:
            return "hr"
        return "employee"

    def create(self, validated_data):
        password = validated_data.pop("password", "")
        role = self.initial_data.get("role", "employee")
        user = User.objects.create(
            username=validated_data["username"],
            first_name=validated_data.get("first_name", ""),
            last_name=validated_data.get("last_name", ""),
            is_staff=role == "hr",
            is_superuser=False,
            is_active=validated_data.get("is_active", True),
        )
        user.set_password(password or "Demo!ChangeMe123")
        user.save()
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop("password", "")
        role = self.initial_data.get("role")
        for field, value in validated_data.items():
            setattr(instance, field, value)
        if role:
            instance.is_staff = role == "hr"
            instance.is_superuser = False
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class PublicHolidaySerializer(serializers.ModelSerializer):
    class Meta:
        model = PublicHoliday
        fields = ("id", "name", "holiday_date", "year", "notes")


class LeavePolicySerializer(serializers.ModelSerializer):
    class Meta:
        model = LeavePolicy
        fields = ("id", "annual_days", "sick_days", "personal_days", "updated_at")
        read_only_fields = ("id", "updated_at")


class SystemSettingSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemSetting
        fields = ("id", "password_reset_enabled", "updated_at")
        read_only_fields = ("id", "updated_at")


class UpcomingEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = UpcomingEvent
        fields = ("id", "title", "event_date", "description", "created_by", "created_at")
        read_only_fields = ("id", "created_by", "created_at")


class LeaveRequestSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source="employee.get_full_name", read_only=True)
    employee_username = serializers.CharField(source="employee.username", read_only=True)
    reviewer_name = serializers.CharField(source="reviewed_by.get_full_name", read_only=True)
    duration_days = serializers.SerializerMethodField()

    class Meta:
        model = LeaveRequest
        fields = (
            "id",
            "employee",
            "employee_name",
            "employee_username",
            "start_date",
            "end_date",
            "leave_type",
            "reason",
            "status",
            "hr_note",
            "reviewed_by",
            "reviewer_name",
            "reviewed_at",
            "duration_days",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "employee",
            "status",
            "reviewed_by",
            "reviewed_at",
            "created_at",
            "updated_at",
        )

    def get_duration_days(self, obj):
        return (obj.end_date - obj.start_date).days + 1

    def validate(self, attrs):
        start = attrs.get("start_date")
        end = attrs.get("end_date")
        if start and end and end < start:
            raise serializers.ValidationError({"end_date": "End date must be on or after start date."})
        if start and start < timezone.localdate():
            raise serializers.ValidationError({"start_date": "Start date cannot be in the past."})

        if start and end:
            request = self.context.get("request")
            overlaps = LeaveRequest.objects.filter(
                employee=request.user,
                status__in=(LeaveRequest.Status.PENDING, LeaveRequest.Status.APPROVED),
                start_date__lte=end,
                end_date__gte=start,
            )
            if overlaps.exists():
                raise serializers.ValidationError(
                    {"non_field_errors": "An existing pending or approved request overlaps these dates."}
                )
        return attrs


class DecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=("approved", "rejected"))
    hr_note = serializers.CharField(required=False, allow_blank=True, max_length=500)
