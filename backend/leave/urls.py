from django.urls import path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    LeavePolicyViewSet,
    LeaveRequestViewSet,
    LoginView,
    PasswordResetRequestViewSet,
    PublicHolidayViewSet,
    SystemSettingViewSet,
    UpcomingEventViewSet,
    UserManagementViewSet,
    change_password,
    forgot_password,
    leave_entitlements,
    profile_picture,
)

router = DefaultRouter()
router.register("leave-requests", LeaveRequestViewSet, basename="leave-request")
router.register("users", UserManagementViewSet, basename="user")
router.register("password-reset-requests", PasswordResetRequestViewSet, basename="password-reset-request")
router.register("public-holidays", PublicHolidayViewSet, basename="public-holiday")
router.register("leave-policy", LeavePolicyViewSet, basename="leave-policy")
router.register("system-settings", SystemSettingViewSet, basename="system-setting")
router.register("upcoming-events", UpcomingEventViewSet, basename="upcoming-event")

urlpatterns = [
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="refresh"),
    path("auth/forgot-password/", forgot_password, name="forgot-password"),
    path("auth/change-password/", change_password, name="change-password"),
    path("auth/profile-picture/", profile_picture, name="profile-picture"),
    path("leave-entitlements/", leave_entitlements, name="leave-entitlements"),
] + router.urls
