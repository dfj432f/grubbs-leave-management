from datetime import date
import mimetypes

from django.contrib.auth import get_user_model
from django.core.files.storage import default_storage
from django.http import FileResponse
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import (
    LeavePolicy,
    LeaveRequest,
    PasswordResetRequest,
    PublicHoliday,
    SystemSetting,
    UpcomingEvent,
    UserProfile,
)
from .permissions import IsEmployee, IsHR
from .serializers import (
    DecisionSerializer,
    LeavePolicySerializer,
    LeaveRequestSerializer,
    LoginSerializer,
    PasswordChangeSerializer,
    PasswordResetRequestSerializer,
    ProfilePictureSerializer,
    PublicHolidaySerializer,
    ResolvePasswordResetSerializer,
    SystemSettingSerializer,
    UpcomingEventSerializer,
    UserManagementSerializer,
)


class LoginView(TokenObtainPairView):
    serializer_class = LoginSerializer
    permission_classes = (AllowAny,)


@api_view(["post"])
@permission_classes([IsAuthenticated])
def change_password(request):
    serializer = PasswordChangeSerializer(data=request.data, context={"request": request})
    serializer.is_valid(raise_exception=True)
    request.user.set_password(serializer.validated_data["new_password"])
    request.user.save(update_fields=["password"])
    return Response({"detail": "Password changed."})


@api_view(["post"])
@permission_classes([AllowAny])
def forgot_password(request):
    setting = SystemSetting.objects.first()
    if setting and not setting.password_reset_enabled:
        return Response(
            {"detail": "Password reset is currently disabled. Contact HR."},
            status=status.HTTP_403_FORBIDDEN,
        )

    username = str(request.data.get("username", "")).strip()
    if not username:
        return Response({"detail": "Username is required."}, status=status.HTTP_400_BAD_REQUEST)

    user = get_user_model().objects.filter(username=username, is_active=True).first()
    if user:
        PasswordResetRequest.objects.get_or_create(
            user=user,
            status=PasswordResetRequest.Status.PENDING,
        )
    return Response({
        "detail": "If the account exists, your password-help request has been sent to HR."
    })


class PasswordResetRequestViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = PasswordResetRequestSerializer
    permission_classes = [IsHR]
    queryset = PasswordResetRequest.objects.select_related("user").filter(
        status=PasswordResetRequest.Status.PENDING,
    )

    @action(detail=True, methods=["post"], serializer_class=ResolvePasswordResetSerializer)
    def resolve(self, request, pk=None):
        reset_request = self.get_object()
        if not reset_request.user.is_active:
            return Response(
                {"detail": "This account is inactive and cannot be reset."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reset_request.user.set_password(serializer.validated_data["temporary_password"])
        reset_request.user.save(update_fields=["password"])
        reset_request.status = PasswordResetRequest.Status.RESOLVED
        reset_request.resolved_by = request.user
        reset_request.resolved_at = timezone.now()
        reset_request.save(update_fields=["status", "resolved_by", "resolved_at"])
        return Response({"detail": "Temporary password set. Share it with the employee securely."})


@api_view(["get", "put"])
@permission_classes([IsAuthenticated])
def profile_picture(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    if request.method == "GET":
        if not profile.picture:
            return Response(status=status.HTTP_204_NO_CONTENT)
        content_type = mimetypes.guess_type(profile.picture.name)[0] or "application/octet-stream"
        return FileResponse(profile.picture.open("rb"), content_type=content_type)

    serializer = ProfilePictureSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    previous_name = profile.picture.name
    profile.picture = serializer.validated_data["picture"]
    profile.save(update_fields=["picture"])
    if previous_name and previous_name != profile.picture.name:
        default_storage.delete(previous_name)
    return Response({"detail": "Profile picture updated."})


class UserManagementViewSet(viewsets.ModelViewSet):
    serializer_class = UserManagementSerializer
    permission_classes = [IsHR]
    queryset = get_user_model().objects.all().order_by("username")
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def destroy(self, request, *args, **kwargs):
        user = self.get_object()
        if user == request.user:
            return Response(
                {"detail": "You cannot deactivate your own account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.is_active = False
        user.save(update_fields=["is_active"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class PublicHolidayViewSet(viewsets.ModelViewSet):
    serializer_class = PublicHolidaySerializer
    queryset = PublicHoliday.objects.all()
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [IsAuthenticated()]
        return [IsHR()]


class UpcomingEventViewSet(viewsets.ModelViewSet):
    serializer_class = UpcomingEventSerializer
    queryset = UpcomingEvent.objects.all()
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [IsAuthenticated()]
        return [IsHR()]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class LeavePolicyViewSet(viewsets.ModelViewSet):
    serializer_class = LeavePolicySerializer
    permission_classes = [IsHR]
    queryset = LeavePolicy.objects.all()
    http_method_names = ["get", "post", "patch", "head", "options"]


class SystemSettingViewSet(viewsets.ModelViewSet):
    serializer_class = SystemSettingSerializer
    permission_classes = [IsHR]
    queryset = SystemSetting.objects.all()
    http_method_names = ["get", "post", "patch", "head", "options"]


@api_view(["get"])
@permission_classes([IsAuthenticated])
def leave_entitlements(request):
    year = timezone.localdate().year
    year_start = date(year, 1, 1)
    year_end = date(year, 12, 31)
    requests = LeaveRequest.objects.filter(
        employee=request.user,
        status=LeaveRequest.Status.APPROVED,
        start_date__lte=year_end,
        end_date__gte=year_start,
    )

    annual_used = 0
    sick_used = 0
    personal_used = 0
    for leave in requests:
        start = max(leave.start_date, year_start)
        end = min(leave.end_date, year_end)
        duration = (end - start).days + 1
        if leave.leave_type.lower() == "annual":
            annual_used += duration
        elif leave.leave_type.lower() in ("sick", "medical"):
            sick_used += duration
        elif leave.leave_type.lower() == "personal":
            personal_used += duration

    policy = LeavePolicy.objects.first()
    annual_total = policy.annual_days if policy else 20
    sick_total = policy.sick_days if policy else 15
    personal_total = policy.personal_days if policy else 0

    return Response({
        "year": year,
        "annual": {"total": annual_total, "used": annual_used, "remaining": max(annual_total - annual_used, 0)},
        "sick": {"total": sick_total, "used": sick_used, "remaining": max(sick_total - sick_used, 0)},
        "personal": {
            "total": personal_total or None,
            "used": personal_used,
            "remaining": max(personal_total - personal_used, 0) if personal_total else None,
        },
        "disclaimer": (
            "Planning figures based on Mauritius employment-law baselines. "
            "Actual entitlements depend on service, workweek, contract and employer policy."
        ),
    })


class LeaveRequestViewSet(viewsets.ModelViewSet):
    serializer_class = LeaveRequestSerializer
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        if user.is_staff and not user.is_superuser:
            return LeaveRequest.objects.select_related("employee", "reviewed_by").all()
        if user.is_superuser:
            return LeaveRequest.objects.none()
        return LeaveRequest.objects.select_related("employee", "reviewed_by").filter(employee=user)

    def get_permissions(self):
        if self.action == "create":
            return [IsEmployee()]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(employee=self.request.user)

    @action(detail=True, methods=["post"], permission_classes=[IsHR])
    def decide(self, request, pk=None):
        leave = self.get_object()
        serializer = DecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if leave.status != LeaveRequest.Status.PENDING:
            return Response(
                {"detail": "This request has already been reviewed."},
                status=status.HTTP_409_CONFLICT,
            )

        leave.status = serializer.validated_data["decision"]
        leave.hr_note = serializer.validated_data.get("hr_note", "")
        leave.reviewed_by = request.user
        leave.reviewed_at = timezone.now()
        leave.save(update_fields=[
            "status",
            "hr_note",
            "reviewed_by",
            "reviewed_at",
            "updated_at",
        ])
        return Response(LeaveRequestSerializer(leave).data)
