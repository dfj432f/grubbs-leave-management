from io import BytesIO
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework.test import APITestCase

from .models import PasswordResetRequest

User = get_user_model()


class PasswordHelpTests(APITestCase):
    def setUp(self):
        self.employee = User.objects.create_user(
            username="employee",
            password="OriginalPassword123",
        )
        self.hr = User.objects.create_user(
            username="hr-user",
            password="HrPassword123",
            is_staff=True,
        )

    def test_forgot_password_creates_request_without_changing_password(self):
        response = self.client.post(
            reverse("forgot-password"),
            {"username": self.employee.username},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("temporary_password", response.data)
        self.assertTrue(self.employee.check_password("OriginalPassword123"))
        self.assertEqual(
            PasswordResetRequest.objects.filter(
                user=self.employee,
                status=PasswordResetRequest.Status.PENDING,
            ).count(),
            1,
        )
        self.client.post(
            reverse("forgot-password"),
            {"username": self.employee.username},
            format="json",
        )
        self.assertEqual(PasswordResetRequest.objects.filter(user=self.employee).count(), 1)

    def test_hr_can_resolve_request_with_temporary_password(self):
        reset_request = PasswordResetRequest.objects.create(user=self.employee)
        self.client.force_authenticate(self.hr)

        response = self.client.post(
            reverse("password-reset-request-resolve", args=[reset_request.pk]),
            {"temporary_password": "TemporaryPassword123"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.employee.refresh_from_db()
        reset_request.refresh_from_db()
        self.assertTrue(self.employee.check_password("TemporaryPassword123"))
        self.assertEqual(reset_request.status, PasswordResetRequest.Status.RESOLVED)


class ProfilePictureTests(APITestCase):
    def setUp(self):
        self.employee = User.objects.create_user(
            username="employee",
            password="OriginalPassword123",
        )
        self.client.force_authenticate(self.employee)
        self.media_dir = TemporaryDirectory()
        self.addCleanup(self.media_dir.cleanup)
        media_settings = override_settings(MEDIA_ROOT=self.media_dir.name)
        media_settings.enable()
        self.addCleanup(media_settings.disable)

    def test_profile_picture_requires_authentication(self):
        self.client.force_authenticate(user=None)
        response = self.client.get(reverse("profile-picture"))
        self.assertEqual(response.status_code, 401)

    def test_missing_profile_picture_returns_no_content(self):
        response = self.client.get(reverse("profile-picture"))
        self.assertEqual(response.status_code, 204)

    def test_employee_can_upload_and_retrieve_private_profile_picture(self):
        image_bytes = BytesIO()
        Image.new("RGB", (2, 2), color="green").save(image_bytes, format="PNG")

        upload_response = self.client.put(
            reverse("profile-picture"),
            {
                "picture": SimpleUploadedFile(
                    "profile.png",
                    image_bytes.getvalue(),
                    content_type="image/png",
                )
            },
            format="multipart",
        )
        self.assertEqual(upload_response.status_code, 200, upload_response.data)

        download_response = self.client.get(reverse("profile-picture"))
        self.assertEqual(download_response.status_code, 200)
        self.assertEqual(download_response["Content-Type"], "image/png")
        self.assertEqual(b"".join(download_response.streaming_content), image_bytes.getvalue())
